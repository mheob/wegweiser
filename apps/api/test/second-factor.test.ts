import { API_PATHS, SECOND_FACTOR_LOCKOUT, meResponseSchema } from '@wegweiser/shared';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';

import { AUTH, type Auth } from '#/auth/auth';
import { INVITATION_VALIDITY_DAYS, createInvitationToken } from '#/auth/invitation-token';
import { DB, type Db } from '#/db/client';
import { createInvitationsRepository } from '#/db/invitations-repository';
import { accounts, passkeys, sessions, twoFactors, users } from '#/db/schema';
import { loadPrincipalData } from '#/db/sign-in-methods';
import { createTestApp, type TestApp } from '#test/test-app';
import { currentCode, totpCode, totpSecretOf, wrongCode } from '#test/totp';
import {
	answerOf,
	authPost,
	clientAddress,
	cookieHeader,
	createUser,
	listSessionIds,
	rawAnswerOf,
	signInAs,
	writeRequest,
} from '#test/users';

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
// Better Auth's limit of wrong codes for one pending sign-in (`beginAttempt(5)` in `verify-totp`).
const CODES_PER_SIGN_IN = 5;
const SIGN_IN = '/api/auth/sign-in/email';
const VERIFY_TOTP = '/api/auth/two-factor/verify-totp';
const ENABLE_TOTP = '/api/auth/two-factor/enable';
const DISABLE_TOTP = '/api/auth/two-factor/disable';
const DELETE_PASSKEY = '/api/auth/passkey/delete-passkey';
const UNLINK_ACCOUNT = '/api/auth/unlink-account';
// Better Auth's two-factor routes the app does not use: they hand out or accept a second factor that
// the security page never shows (the app's secret, backup codes, a mailed code).
const UNUSED_TWO_FACTOR_ROUTES = [
	'/api/auth/two-factor/get-totp-uri',
	'/api/auth/two-factor/generate-backup-codes',
	'/api/auth/two-factor/verify-backup-code',
	'/api/auth/two-factor/send-otp',
	'/api/auth/two-factor/verify-otp',
];
const NEW_PASSWORD = 'ein-langes-Beispielpasswort';
const WRONG_PASSWORD = 'falsches-Passwort-123';
const LAST_SIGN_IN_METHOD = { code: 'LAST_SIGN_IN_METHOD' };
const EVIL_ORIGIN = 'https://evil.example';

const enableResponseSchema = z.object({ totpURI: z.string() });

/**
 * Starts a POST below `/api/auth` from a client address of its own, so that Better Auth's rate
 * limits (three per 10 seconds on sign-in and the two-factor routes) stay out of these tests.
 *
 * @param app - The app under test.
 * @param path - The full path.
 * @param cookie - The `Cookie` header, if any.
 * @returns The supertest request, to add a body to.
 */
function post(app: TestApp, path: string, cookie?: string): request.Test {
	const req = authPost(app, path).set('X-Forwarded-For', clientAddress());
	return cookie === undefined ? req : req.set('Cookie', cookie);
}

/**
 * Accepts a fresh invitation for a person, as the invitation page does.
 *
 * @param app - The app under test.
 * @param userId - The invited person.
 * @returns The `Cookie` header of the setup session.
 */
async function acceptInvitation(app: TestApp, userId: string): Promise<string> {
	const { token, tokenHash } = createInvitationToken();
	await createInvitationsRepository(app.get<Db>(DB)).create({
		createdBy: null,
		expiresAt: new Date(Date.now() + INVITATION_VALIDITY_DAYS * DAY_MS),
		purpose: 'invite',
		tokenHash,
		userId,
	});
	const res = await post(app, API_PATHS.acceptInvitation).send({ token });

	expect(res.status).toBe(200);

	return cookieHeader(res);
}

/**
 * Creates the first password through the app's own route.
 *
 * @param app - The app under test.
 * @param cookie - The session.
 * @param password - The new password.
 * @returns The response.
 */
async function createPassword(
	app: TestApp,
	cookie: string,
	password = NEW_PASSWORD,
): Promise<request.Response> {
	return writeRequest(app, 'post', API_PATHS.accountPassword)
		.set('Cookie', cookie)
		.send({ password });
}

/**
 * @param app - The app under test.
 * @param userId - The person.
 * @returns The ids of the person's passkeys.
 */
async function passkeyIds(app: TestApp, userId: string): Promise<string[]> {
	const rows = await app
		.get<Db>(DB)
		.select({ id: passkeys.id })
		.from(passkeys)
		.where(eq(passkeys.userId, userId));
	return rows.map((row) => row.id);
}

/**
 * @param app - The app under test.
 * @param userId - The person.
 * @param providerId - `credential`, `google` or `microsoft`.
 * @returns The id of the person's account row of that provider.
 */
async function accountId(app: TestApp, userId: string, providerId: string): Promise<string> {
	const [row] = await app
		.get<Db>(DB)
		.select({ id: accounts.id })
		.from(accounts)
		.where(and(eq(accounts.userId, userId), eq(accounts.providerId, providerId)));
	return row.id;
}

/**
 * @param app - The app under test.
 * @param userId - The person.
 * @returns The person's sign-in methods.
 */
async function methodsOf(app: TestApp, userId: string): Promise<unknown> {
	const data = await loadPrincipalData(app.get<Db>(DB), userId);
	return data?.methods;
}

/**
 * Deactivates a person directly, as an admin will (Task 6).
 *
 * @param app - The app under test.
 * @param userId - The person.
 */
async function deactivate(app: TestApp, userId: string): Promise<void> {
	await app
		.get<Db>(DB)
		.update(users)
		.set({ deactivatedAt: new Date() })
		.where(eq(users.id, userId));
}

describe('setup and the second factor', () => {
	let app: TestApp | undefined;

	/**
	 * Starts the app and keeps it, so that the test can close it.
	 *
	 * @returns The initialized app.
	 */
	async function start(): Promise<TestApp> {
		app = await createTestApp();
		return app;
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
		vi.restoreAllMocks();
	});

	it('setup with password and authenticator app completes the setup', async () => {
		const current = await start();
		const user = await createUser(current);
		const setup = await acceptInvitation(current, user.id);

		const created = await createPassword(current, setup);

		expect(created.status).toBe(204);

		const enabled = await post(current, ENABLE_TOTP, setup).send({ password: NEW_PASSWORD });

		expect(enabled.status).toBe(200);

		const secret = totpSecretOf(enableResponseSchema.parse(enabled.body).totpURI);
		const verified = await post(current, VERIFY_TOTP, setup).send({ code: totpCode(secret) });

		expect(verified.status).toBe(200);

		// Better Auth replaces the session once the app is verified.
		const me = await request(current.getHttpServer())
			.get(API_PATHS.me)
			.set('Cookie', cookieHeader(verified));

		expect(me.status).toBe(200);
		expect(meResponseSchema.parse(me.body)).toMatchObject({
			methods: { password: true, totp: true },
			setupComplete: true,
		});
	});

	it('password sign-in asks for the code', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['password', 'totp'] });
		const signIn = await post(current, SIGN_IN).send({
			email: user.email,
			password: user.password,
		});

		expect(answerOf(signIn)).toMatchObject({ body: { twoFactorRedirect: true }, status: 200 });
		expect(cookieHeader(signIn)).not.toContain('wg.session_token=');
		await expect(listSessionIds(current, user.id)).resolves.toStrictEqual([]);

		const verified = await post(current, VERIFY_TOTP, cookieHeader(signIn)).send({
			code: currentCode(user),
		});

		expect({
			session: cookieHeader(verified).includes('wg.session_token='),
			status: verified.status,
		}).toStrictEqual({ session: true, status: 200 });
		await expect(listSessionIds(current, user.id)).resolves.toHaveLength(1);
	});

	it('locks the code step after too many wrong codes, as long as the sign-in page says', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['password', 'totp'] });
		const credentials = { email: user.email, password: user.password };
		const signIns = SECOND_FACTOR_LOCKOUT.maxFailedAttempts / CODES_PER_SIGN_IN;
		const before = Date.now();
		const statuses: number[] = [];
		let pending = '';
		// Better Auth ends a pending sign-in after five wrong codes: the person signs in again.
		for (let signIn = 0; signIn < signIns; signIn += 1) {
			// oxlint-disable-next-line no-await-in-loop -- one after the other, like a person
			pending = cookieHeader(await post(current, SIGN_IN).send(credentials));
			for (let attempt = 0; attempt < CODES_PER_SIGN_IN; attempt += 1) {
				// oxlint-disable-next-line no-await-in-loop -- one after the other, like a person
				const res = await post(current, VERIFY_TOTP, pending).send({ code: wrongCode(user) });
				statuses.push(res.status);
			}
		}
		const after = Date.now();
		const locked = await post(current, VERIFY_TOTP, pending).send({ code: currentCode(user) });
		const [row] = await current
			.get<Db>(DB)
			.select({ lockedUntil: twoFactors.lockedUntil })
			.from(twoFactors)
			.where(eq(twoFactors.userId, user.id));
		const lockMs = SECOND_FACTOR_LOCKOUT.minutes * MINUTE_MS;

		expect(statuses).toStrictEqual(
			Array.from({ length: SECOND_FACTOR_LOCKOUT.maxFailedAttempts }, () => 401),
		);
		expect(answerOf(locked)).toMatchObject({
			body: { code: 'ACCOUNT_TEMPORARILY_LOCKED' },
			status: 429,
		});
		expect(row.lockedUntil?.getTime()).toBeGreaterThanOrEqual(before + lockMs);
		expect(row.lockedUntil?.getTime()).toBeLessThanOrEqual(after + lockMs);
	});

	it('ends a pending sign-in after five wrong codes', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['password', 'totp'] });
		const pending = cookieHeader(
			await post(current, SIGN_IN).send({ email: user.email, password: user.password }),
		);
		for (let attempt = 0; attempt < CODES_PER_SIGN_IN; attempt += 1) {
			// oxlint-disable-next-line no-await-in-loop -- one after the other, like a person
			await post(current, VERIFY_TOTP, pending).send({ code: wrongCode(user) });
		}
		const ended = await post(current, VERIFY_TOTP, pending).send({ code: currentCode(user) });

		expect(answerOf(ended)).toMatchObject({
			body: { code: 'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE' },
			status: 400,
		});
	});

	it('a password without a verified authenticator app does not sign in', async () => {
		const current = await start();
		const withoutApp = await createUser(current, { methods: ['password'] });
		const withApp = await createUser(current, { methods: ['password', 'totp'] });
		const unverified = await createUser(current, { methods: ['password', 'totp'] });
		// Added, but never confirmed with a first code.
		await current
			.get<Db>(DB)
			.update(twoFactors)
			.set({ verified: false })
			.where(eq(twoFactors.userId, unverified.id));
		const { password } = await current.get<Auth>(AUTH).$context;
		const hash = vi.spyOn(password, 'hash');
		const verify = vi.spyOn(password, 'verify');

		const refused = await post(current, SIGN_IN).send({
			email: withoutApp.email,
			password: withoutApp.password,
		});

		// The same work as for an unknown address: one hash, no comparison.
		expect(hash).toHaveBeenCalledOnce();
		expect(verify).not.toHaveBeenCalled();

		// Better Auth's own answer for a wrong password, and for an unknown address.
		const wrong = await post(current, SIGN_IN).send({
			email: withApp.email,
			password: WRONG_PASSWORD,
		});
		const unknown = await post(current, SIGN_IN).send({
			email: 'max.muster@example.org',
			password: WRONG_PASSWORD,
		});
		const refusedUnverified = await post(current, SIGN_IN).send({
			email: unverified.email,
			password: unverified.password,
		});

		expect(wrong.status).toBe(401);

		const asWrong = { ...rawAnswerOf(wrong), cookies: '' };

		expect([
			rawAnswerOf(refused),
			rawAnswerOf(unknown),
			rawAnswerOf(refusedUnverified),
		]).toStrictEqual([asWrong, asWrong, asWrong]);
		await expect(
			Promise.all([listSessionIds(current, withoutApp.id), listSessionIds(current, unverified.id)]),
		).resolves.toStrictEqual([[], []]);
	});

	it('a password without an app does not sign in in another spelling or as a form', async () => {
		const current = await start();
		const withoutApp = await createUser(current, { methods: ['password'] });
		const withApp = await createUser(current, { methods: ['password', 'totp'] });
		const wrong = await post(current, SIGN_IN).send({
			email: withApp.email,
			password: WRONG_PASSWORD,
		});
		// Better Auth finds the address in any case, and reads form bodies too.
		const upperCase = await post(current, SIGN_IN).send({
			email: withoutApp.email.toUpperCase(),
			password: withoutApp.password,
		});
		const form = await post(current, SIGN_IN)
			.type('form')
			.send({ email: withoutApp.email, password: withoutApp.password });
		const asWrong = { ...rawAnswerOf(wrong), cookies: '' };

		expect([rawAnswerOf(upperCase), rawAnswerOf(form)]).toStrictEqual([asWrong, asWrong]);
		await expect(listSessionIds(current, withoutApp.id)).resolves.toStrictEqual([]);
	});

	it('a sign-in from another site does not tell who has no authenticator app', async () => {
		const current = await start();
		const withoutApp = await createUser(current, { methods: ['password'] });
		const withApp = await createUser(current, { methods: ['password', 'totp'] });
		const answers = [];
		for (const email of [withoutApp.email, withApp.email, 'max.muster@example.org']) {
			// oxlint-disable-next-line no-await-in-loop -- one after the other, like an attacker
			const res = await post(current, SIGN_IN)
				.set('Origin', EVIL_ORIGIN)
				.send({ email, password: WRONG_PASSWORD });
			answers.push({ status: res.status, text: res.text });
		}

		expect(answers[0]).toMatchObject({ status: 403 });
		expect(answers[1]).toStrictEqual(answers[0]);
		expect(answers[2]).toStrictEqual(answers[0]);
	});

	it('a second password is refused', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['password'] });
		const res = await createPassword(current, await signInAs(current, user.id));

		expect(res.status).toBe(409);
		expect(res.body).toStrictEqual({ error: 'password_exists' });
	});

	it('the last sign-in method cannot be removed', async () => {
		const current = await start();
		const only = await createUser(current, { methods: ['password', 'totp'] });
		const refused = await post(current, DISABLE_TOTP, await signInAs(current, only.id)).send({
			password: only.password,
		});

		expect(refused.status).toBe(400);
		expect(refused.body).toMatchObject(LAST_SIGN_IN_METHOD);
		await expect(methodsOf(current, only.id)).resolves.toMatchObject({
			password: true,
			totp: true,
		});

		const withPasskey = await createUser(current, { methods: ['passkey', 'password', 'totp'] });
		const allowed = await post(current, DISABLE_TOTP, await signInAs(current, withPasskey.id)).send(
			{ password: withPasskey.password },
		);

		expect(allowed.status).toBe(200);
	});

	it('the last passkey cannot be removed', async () => {
		const current = await start();
		const only = await createUser(current, { methods: ['passkey'] });
		const [onlyPasskey] = await passkeyIds(current, only.id);
		const refused = await post(current, DELETE_PASSKEY, await signInAs(current, only.id)).send({
			id: onlyPasskey,
		});

		expect(refused.status).toBe(400);
		expect(refused.body).toMatchObject(LAST_SIGN_IN_METHOD);
		await expect(passkeyIds(current, only.id)).resolves.toStrictEqual([onlyPasskey]);

		const withPassword = await createUser(current, { methods: ['passkey', 'password', 'totp'] });
		const [passkey] = await passkeyIds(current, withPassword.id);
		const allowed = await post(
			current,
			DELETE_PASSKEY,
			await signInAs(current, withPassword.id),
		).send({ id: passkey });

		expect(allowed.status).toBe(200);
		await expect(passkeyIds(current, withPassword.id)).resolves.toStrictEqual([]);
	});

	it('the last linked account or password cannot be unlinked', async () => {
		const current = await start();
		const google = await createUser(current, { methods: ['google'] });
		const refusedGoogle = await post(
			current,
			UNLINK_ACCOUNT,
			await signInAs(current, google.id),
		).send({ accountId: await accountId(current, google.id, 'google') });
		const password = await createUser(current, { methods: ['password', 'totp'] });
		const refusedPassword = await post(
			current,
			UNLINK_ACCOUNT,
			await signInAs(current, password.id),
		).send({ accountId: await accountId(current, password.id, 'credential') });

		const lastMethod = { body: LAST_SIGN_IN_METHOD, status: 400 };

		expect([answerOf(refusedGoogle), answerOf(refusedPassword)]).toMatchObject([
			lastMethod,
			lastMethod,
		]);

		const both = await createUser(current, { methods: ['google', 'password', 'totp'] });
		const allowed = await post(current, UNLINK_ACCOUNT, await signInAs(current, both.id)).send({
			accountId: await accountId(current, both.id, 'credential'),
		});

		expect(allowed.status).toBe(200);
		await expect(methodsOf(current, both.id)).resolves.toMatchObject({
			password: false,
			sso: ['google'],
		});
	});

	it('turning off the authenticator app also removes the password', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['passkey', 'password', 'totp'] });
		const disabled = await post(current, DISABLE_TOTP, await signInAs(current, user.id)).send({
			password: user.password,
		});

		expect(disabled.status).toBe(200);
		await expect(methodsOf(current, user.id)).resolves.toMatchObject({
			password: false,
			totp: false,
		});

		// Better Auth replaces the session when the app is turned off.
		const created = await createPassword(
			current,
			cookieHeader(disabled),
			'ein-neues-Beispielpasswort',
		);

		expect(created.status).toBe(204);
	});

	it('keeps the password when turning off the app fails', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['passkey', 'password', 'totp'] });
		const res = await post(current, DISABLE_TOTP, await signInAs(current, user.id)).send({
			password: WRONG_PASSWORD,
		});

		expect(res.status).toBe(400);
		await expect(methodsOf(current, user.id)).resolves.toMatchObject({
			password: true,
			totp: true,
		});
	});

	it('offers no other way to read or use a second factor', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['password', 'totp'] });
		const session = await signInAs(current, user.id);
		const answers = await Promise.all(
			UNUSED_TWO_FACTOR_ROUTES.map(async (path) => {
				const res = await post(current, path, session).send({
					code: currentCode(user),
					password: user.password,
				});
				return { path, status: res.status, text: res.text } as const;
			}),
		);

		expect(Object.fromEntries(answers.map(({ path, status }) => [path, status]))).toStrictEqual(
			Object.fromEntries(UNUSED_TWO_FACTOR_ROUTES.map((path) => [path, 404])),
		);
		expect(answers.map(({ text }) => text).join('\n')).not.toContain(user.totpSecret);
	});

	it('a deactivated person gets no session', async () => {
		const current = await start();
		const user = await createUser(current, { deactivated: true, methods: ['password', 'totp'] });
		const wrong = await post(current, SIGN_IN).send({
			email: user.email,
			password: WRONG_PASSWORD,
		});
		const signIn = await post(current, SIGN_IN).send({
			email: user.email,
			password: user.password,
		});

		// The right password of a deactivated person gets the answer to a wrong one.
		expect(rawAnswerOf(signIn)).toStrictEqual({ ...rawAnswerOf(wrong), cookies: '' });
		await expect(listSessionIds(current, user.id)).resolves.toStrictEqual([]);
	});

	it('a person deactivated during the sign-in gets no session', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['password', 'totp'] });
		const signIn = await post(current, SIGN_IN).send({
			email: user.email,
			password: user.password,
		});

		expect(signIn.body).toMatchObject({ twoFactorRedirect: true });

		await deactivate(current, user.id);
		const verified = await post(current, VERIFY_TOTP, cookieHeader(signIn)).send({
			code: currentCode(user),
		});

		expect(verified.status).toBe(401);
		expect(cookieHeader(verified)).not.toContain('wg.session_token=');
		await expect(listSessionIds(current, user.id)).resolves.toStrictEqual([]);
	});
});

describe('creating the first password (POST /api/account/password)', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('answers 401 without a session', async () => {
		app = await createTestApp();
		const res = await writeRequest(app, 'post', API_PATHS.accountPassword).send({
			password: NEW_PASSWORD,
		});

		expect(res.status).toBe(401);
		expect(res.body).toStrictEqual({ error: 'unauthenticated' });
	});

	it('refuses a write from another site', async () => {
		app = await createTestApp();
		const user = await createUser(app);
		const res = await request(app.getHttpServer())
			.post(API_PATHS.accountPassword)
			.set('Origin', EVIL_ORIGIN)
			.set('Cookie', await signInAs(app, user.id))
			.send({ password: NEW_PASSWORD });

		expect(res.status).toBe(403);
		expect(res.body).toStrictEqual({ error: 'forbidden' });
		await expect(methodsOf(app, user.id)).resolves.toMatchObject({ password: false });
	});

	it('refuses a short password', async () => {
		app = await createTestApp();
		const user = await createUser(app);
		const res = await createPassword(app, await signInAs(app, user.id), 'zu-kurz');

		expect(res.status).toBe(400);
		expect(res.body).toStrictEqual({ error: 'invalid_request' });
		await expect(methodsOf(app, user.id)).resolves.toMatchObject({ password: false });
	});

	it('works during setup', async () => {
		app = await createTestApp();
		const user = await createUser(app);
		const res = await createPassword(app, await signInAs(app, user.id));

		expect(res.status).toBe(204);
		await expect(methodsOf(app, user.id)).resolves.toMatchObject({ password: true });
	});

	it('works in the session of an accepted invitation', async () => {
		app = await createTestApp();
		const user = await createUser(app);
		const res = await createPassword(app, await acceptInvitation(app, user.id));

		expect(res.status).toBe(204);
		await expect(methodsOf(app, user.id)).resolves.toMatchObject({ password: true });
	});

	it('refuses a session older than a day', async () => {
		app = await createTestApp();
		const user = await createUser(app);
		const cookie = await signInAs(app, user.id);
		await app
			.get<Db>(DB)
			.update(sessions)
			.set({ createdAt: new Date(Date.now() - 2 * DAY_MS) })
			.where(eq(sessions.userId, user.id));
		const res = await createPassword(app, cookie);

		expect(answerOf(res)).toStrictEqual({ body: { error: 'session_not_fresh' }, status: 403 });
		await expect(methodsOf(app, user.id)).resolves.toMatchObject({ password: false });
	});

	it('refuses a second password created at the same moment', async () => {
		const current = await createTestApp();
		app = current;
		const user = await createUser(current);
		const { internalAdapter } = await current.get<Auth>(AUTH).$context;
		const findCredentialAccount = internalAdapter.findCredentialAccount.bind(internalAdapter);
		// Another request stores its password after this one looked for one and before it inserts.
		vi.spyOn(internalAdapter, 'findCredentialAccount').mockImplementation(async (userId) => {
			const found = await findCredentialAccount(userId);
			await current.get<Db>(DB).insert(accounts).values({
				accountId: user.id,
				password: 'beispiel-hash',
				providerId: 'credential',
				userId,
			});
			return found;
		});
		const res = await createPassword(current, await signInAs(current, user.id));

		expect(answerOf(res)).toStrictEqual({ body: { error: 'password_exists' }, status: 409 });
		await expect(
			current
				.get<Db>(DB)
				.select({ id: accounts.id })
				.from(accounts)
				.where(eq(accounts.userId, user.id)),
		).resolves.toHaveLength(1);
	});
});
