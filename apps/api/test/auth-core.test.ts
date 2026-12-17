import { inspect } from 'node:util';

import { Logger } from '@nestjs/common';
import { API_PATHS } from '@wegweiser/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { AUTH, type Auth, buildAuthOptions } from '#/auth/auth';
import type { AppConfig } from '#/config';
import { DB, type Db } from '#/db/client';
import { passkeys, sessions, users } from '#/db/schema';
import { ProbeController } from '#test/probe.controller';
import { TEST_CONFIG, createTestApp, type TestApp } from '#test/test-app';
import { createTestDb } from '#test/test-db';
import {
	answerOf,
	authPost,
	cookieHeader,
	createUser,
	listSessionIds,
	setCookies,
	signInAs,
	writeRequest,
} from '#test/users';

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/u;
const WRONG_PASSWORD = 'falsches-Passwort-123';
const SIGN_IN = '/api/auth/sign-in/email';
// Twice the API's limit of 100 kB.
const LARGE_BODY_LENGTH = 200 * 1024;
const PAYLOAD_TOO_LARGE = { code: 'PAYLOAD_TOO_LARGE', message: 'Payload Too Large' };
// Postgres' error code for a broken unique constraint.
const UNIQUE_VIOLATION = '23505';

// The paths that `disabledPaths` closes, besides the self sign-up.
const OTHER_DISABLED_PATHS = [
	'/request-password-reset',
	'/change-email',
	'/delete-user',
	'/update-user',
	'/send-verification-email',
];

/**
 * The options for another origin, without an app.
 *
 * @param appOrigin - The origin the options are for.
 * @returns The options `buildAuthOptions` builds.
 */
async function optionsFor(appOrigin: string): Promise<ReturnType<typeof buildAuthOptions>> {
	const config: AppConfig = { ...TEST_CONFIG, appOrigin };
	return buildAuthOptions({ config, db: await createTestDb() });
}

describe('better auth in the API', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('answers under /api/auth', async () => {
		app = await createTestApp();
		const res = await request(app.getHttpServer()).get('/api/auth/ok');

		expect(res.status).toBe(200);
		expect(res.body).toStrictEqual({ ok: true });
		// The auth handler comes after the header middleware.
		expect(res.headers['cache-control']).toBe('no-store');
		expect(res.headers['x-content-type-options']).toBe('nosniff');
	});

	it('refuses self sign-up', async () => {
		app = await createTestApp();
		const res = await authPost(app, '/api/auth/sign-up/email').send({
			email: 'max.muster@example.org',
			name: 'Max Muster',
			password: 'ein-langes-Passwort-123',
		});

		expect(res.status).toBe(404);
		expect(setCookies(res)).toBe('');
	});

	it.each(OTHER_DISABLED_PATHS)('keeps %s closed', async (path) => {
		app = await createTestApp();
		const res = await authPost(app, `/api/auth${path}`).send({});

		expect(res.status).toBe(404);
	});

	it('refuses a wrong password', async () => {
		app = await createTestApp();
		const user = await createUser(app, { methods: ['password', 'totp'] });
		const res = await authPost(app, SIGN_IN).send({ email: user.email, password: WRONG_PASSWORD });

		expect(res.status).toBe(401);
		expect(setCookies(res)).toBe('');
	});

	it('asks for the code after the right password', async () => {
		app = await createTestApp();
		const user = await createUser(app, { methods: ['password', 'totp'] });
		const res = await authPost(app, SIGN_IN).send({ email: user.email, password: user.password });

		expect(answerOf(res)).toMatchObject({ body: { twoFactorRedirect: true }, status: 200 });

		// No session yet: only the short-lived cookie of the pending second factor.
		const cookies = cookieHeader(res);

		expect(cookies).not.toContain('wg.session_token=');
		expect(cookies).toContain('wg.two_factor=');
		expect(setCookies(res)).toContain('HttpOnly');
		expect(setCookies(res)).toContain('SameSite=Lax');
	});

	it('stores ids as uuid', async () => {
		app = await createTestApp();
		const user = await createUser(app, { methods: ['passkey'] });
		await signInAs(app, user.id);

		expect(user.id).toMatch(UUID);

		// The session is Better Auth's own insert: Postgres generates its id.
		const sessionIds = await listSessionIds(app, user.id);

		expect(sessionIds).toHaveLength(1);
		expect(sessionIds[0]).toMatch(UUID);
	});

	it('keeps JSON bodies working for Nest routes', async () => {
		app = await createTestApp({ controllers: [ProbeController] });
		const res = await writeRequest(app, 'post', '/api/probe/echo').send({ name: 'Beispiel' });

		expect(res.status).toBe(201);
		expect(res.body).toStrictEqual({ name: 'Beispiel' });
	});

	it('refuses a large body', async () => {
		app = await createTestApp({ controllers: [ProbeController] });
		const res = await writeRequest(app, 'post', '/api/probe/echo').send({
			name: 'x'.repeat(200 * 1024),
		});

		expect(res.status).toBe(413);
		expect(res.body).toStrictEqual({ error: 'request_failed' });
	});

	it('refuses a large body on the auth routes', async () => {
		app = await createTestApp();
		const user = await createUser(app, { methods: ['password', 'totp'] });
		const large = JSON.stringify({ email: user.email, password: 'x'.repeat(LARGE_BODY_LENGTH) });
		const declared = await authPost(app, SIGN_IN)
			.set('Content-Type', 'application/json')
			.send(large);

		// Better Auth's error format `{ code, message }`, as every answer below `/api/auth`.
		expect(answerOf(declared)).toStrictEqual({ body: PAYLOAD_TOO_LARGE, status: 413 });

		// Written before the end: without `Content-Length`, as `Transfer-Encoding: chunked`.
		const chunked = authPost(app, SIGN_IN).set('Content-Type', 'application/json');
		chunked.write(large);
		const res = await chunked;

		expect(answerOf(res)).toStrictEqual({ body: PAYLOAD_TOO_LARGE, status: 413 });

		const normal = await authPost(app, SIGN_IN).send({
			email: user.email,
			password: user.password,
		});

		expect(answerOf(normal)).toMatchObject({ body: { twoFactorRedirect: true }, status: 200 });
	});

	it('reads a chunked body within the limit', async () => {
		app = await createTestApp();
		const user = await createUser(app, { methods: ['password', 'totp'] });
		const chunked = authPost(app, SIGN_IN).set('Content-Type', 'application/json');
		chunked.write(JSON.stringify({ email: user.email, password: user.password }));
		const res = await chunked;

		// Only the right password leads to the second factor: Better Auth read the whole body.
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ twoFactorRedirect: true });
	});

	it('limits repeated password attempts', async () => {
		const current = await createTestApp();
		app = current;
		const user = await createUser(current, { methods: ['password', 'totp'] });
		const attempt = async (address: string): Promise<number> => {
			const res = await authPost(current, SIGN_IN)
				.set('X-Forwarded-For', address)
				.send({ email: user.email, password: WRONG_PASSWORD });
			return res.status;
		};

		// Better Auth allows three sign-in attempts per 10 seconds and client address.
		const statuses = [
			await attempt('203.0.113.7'),
			await attempt('203.0.113.7'),
			await attempt('203.0.113.7'),
			await attempt('203.0.113.7'),
		];

		expect(statuses).toStrictEqual([401, 401, 401, 429]);
		// The limit keys on the client address in `X-Forwarded-For`: another address still gets through.
		await expect(attempt('203.0.113.8')).resolves.toBe(401);
	});

	it('refuses a second passkey with the same credential id', async () => {
		const db = await createTestDb();
		const [erika, max] = await db
			.insert(users)
			.values([
				{ email: 'erika.beispiel@example.org', name: 'Erika Beispiel' },
				{ email: 'max.muster@example.org', name: 'Max Muster' },
			])
			.returning({ id: users.id });
		const passkey = {
			backedUp: false,
			counter: 0,
			credentialID: 'beispiel-credential-id',
			deviceType: 'singleDevice',
			publicKey: 'beispiel-public-key',
		};
		await db.insert(passkeys).values({ ...passkey, userId: erika.id });

		// The passkey plugin inserts without looking for the id first; the database refuses it.
		await expect(db.insert(passkeys).values({ ...passkey, userId: max.id })).rejects.toMatchObject({
			cause: { code: UNIQUE_VIOLATION },
		});
	});

	it('sets safe cookie attributes', async () => {
		const https = await optionsFor('https://beirat.example.org');
		const local = await optionsFor('http://localhost:3000');

		expect(https.advanced.useSecureCookies).toBe(true);
		expect(https.advanced.defaultCookieAttributes).toStrictEqual({
			httpOnly: true,
			sameSite: 'lax',
		});
		expect(local.advanced.useSecureCookies).toBe(false);
	});

	it('never lets Better Auth create a user', async () => {
		const options = await optionsFor('https://beirat.example.org');
		const { validateUserInfo } = options.user;
		const user = { email: 'paula.probe@example.org', name: 'Paula Probe' };

		expect(
			validateUserInfo({ source: { action: 'create-user', method: 'email-password' }, user }),
		).toStrictEqual({ error: 'invitation_required' });
		expect(
			validateUserInfo({
				source: { action: 'create-user', method: 'oauth', oauth: { providerId: 'google' } },
				user,
			}),
		).toStrictEqual({ error: 'invitation_required' });
		expect(
			validateUserInfo({
				source: { action: 'link-account', method: 'oauth', oauth: { providerId: 'google' } },
				user,
			}),
		).toBeUndefined();
		expect(
			validateUserInfo({
				source: { action: 'sign-in', method: 'oauth', oauth: { providerId: 'google' } },
				user,
			}),
		).toBeUndefined();
	});
});

/** Stands in for a console or logger method: what it gets is captured, not printed. */
function quiet(): void {
	// Nothing.
}

/**
 * Catches everything the app writes to the console or to Nest's logger from now on, and keeps it out
 * of the test output.
 *
 * @returns A function that returns all of it as text, objects and errors fully expanded, or an empty
 *   string when nothing was written.
 */
function captureLogs(): () => string {
	const spies = [
		vi.spyOn(console, 'debug').mockImplementation(quiet),
		vi.spyOn(console, 'error').mockImplementation(quiet),
		vi.spyOn(console, 'info').mockImplementation(quiet),
		vi.spyOn(console, 'log').mockImplementation(quiet),
		vi.spyOn(console, 'warn').mockImplementation(quiet),
		vi.spyOn(Logger.prototype, 'debug').mockImplementation(quiet),
		vi.spyOn(Logger.prototype, 'error').mockImplementation(quiet),
		vi.spyOn(Logger.prototype, 'fatal').mockImplementation(quiet),
		vi.spyOn(Logger.prototype, 'log').mockImplementation(quiet),
		vi.spyOn(Logger.prototype, 'verbose').mockImplementation(quiet),
		vi.spyOn(Logger.prototype, 'warn').mockImplementation(quiet),
	];
	return () => {
		const calls: unknown[] = [];
		for (const spy of spies) calls.push(...spy.mock.calls);
		if (calls.length === 0) return '';
		return inspect(calls, { depth: 10, maxArrayLength: null, maxStringLength: null });
	};
}

describe('logging of better auth', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
		vi.restoreAllMocks();
	});

	it('never logs the parameters of a failed database query', async () => {
		const current = await createTestApp();
		app = current;
		const db = current.get<Db>(DB);
		const user = await createUser(current, { methods: ['passkey'] });
		const cookie = await signInAs(current, user.id);
		const [{ token }] = await db
			.select({ token: sessions.token })
			.from(sessions)
			.where(eq(sessions.userId, user.id));
		const logs = captureLogs();
		// As if the database failed: every query on `sessions` fails, and the error Drizzle throws
		// carries the session token as a parameter of the query.
		await db.execute(sql`alter table sessions rename to sessions_unreachable`);
		const server = current.getHttpServer();
		const session = await request(server).get('/api/auth/get-session').set('Cookie', cookie);
		const signOut = await authPost(current, '/api/auth/sign-out').set('Cookie', cookie).send({});
		const me = await request(server).get(API_PATHS.me).set('Cookie', cookie);
		const text = logs();

		expect({ me: answerOf(me), session: session.status }).toStrictEqual({
			me: { body: { error: 'internal_error' }, status: 500 },
			session: 500,
		});
		// Logged: what failed, by its name and its code (Postgres: undefined table).
		expect({
			code: text.includes('42P01'),
			name: text.includes('DrizzleQueryError'),
		}).toStrictEqual({ code: true, name: true });
		// Never: the query and its parameters.
		expect({ query: text.includes('Failed query'), token: text.includes(token) }).toStrictEqual({
			query: false,
			token: false,
		});
		expect([session.text, signOut.text, me.text].join('\n')).not.toContain(token);
	});

	it('never prints an unexpected error', async () => {
		const current = await createTestApp();
		app = current;
		const secret = 'beispiel-parameter-0815';
		const { internalAdapter } = await current.get<Auth>(AUTH).$context;
		const failure = new Error(`Failed query: select from users\nparams: ${secret}`);
		failure.name = 'DrizzleQueryError';
		vi.spyOn(internalAdapter, 'findUserByEmail').mockRejectedValue(failure);
		const logs = captureLogs();
		const res = await authPost(current, SIGN_IN).send({
			email: 'paula.probe@example.org',
			password: WRONG_PASSWORD,
		});
		const text = logs();

		expect(res.status).toBe(500);
		// Better Auth's error format, as every answer below `/api/auth`.
		expect(res.body).toStrictEqual({
			code: 'INTERNAL_SERVER_ERROR',
			message: 'Internal Server Error',
		});
		expect(text).toContain('DrizzleQueryError');
		expect(text).not.toContain(secret);
	});

	it('does not warn about a wrong password', async () => {
		const current = await createTestApp();
		app = current;
		const user = await createUser(current, { methods: ['password', 'totp'] });
		const logs = captureLogs();
		const res = await authPost(current, SIGN_IN).send({
			email: user.email,
			password: WRONG_PASSWORD,
		});

		expect(res.status).toBe(401);
		expect(logs()).toBe('');
	});
});
