import { createHash } from 'node:crypto';

import { API_PATHS } from '@wegweiser/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import {
	INVITATION_VALIDITY_DAYS,
	createInvitationToken,
	hashInvitationToken,
	invitationLink,
} from '#/auth/invitation-token';
import { DB, type Db } from '#/db/client';
import {
	type InvitationsRepository,
	createInvitationsRepository,
} from '#/db/invitations-repository';
import { invitations, users } from '#/db/schema';
import { createTestApp, type TestApp } from '#test/test-app';
import {
	answerOf,
	authPost,
	clientAddress,
	cookieHeader,
	createUser,
	listSessionIds,
	setCookies,
} from '#test/users';

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const INVITATION_INVALID = { code: 'INVITATION_INVALID' };
const EVIL_ORIGIN = 'https://evil.example';
// The rate limit of `/invitation/accept`: five attempts per minute and client address.
const ATTEMPTS_PER_MINUTE = 5;

/**
 * Creates an invitation for a person, as `UsersService` will (Task 6).
 *
 * @param app - The app under test.
 * @param userId - The invited person.
 * @param validForMs - How long the link stays valid from now; default seven days. A negative value
 *   creates an expired link.
 * @returns The token of the link.
 */
async function invite(
	app: TestApp,
	userId: string,
	validForMs = INVITATION_VALIDITY_DAYS * DAY_MS,
): Promise<string> {
	const { token, tokenHash } = createInvitationToken();
	await createInvitationsRepository(app.get<Db>(DB)).create({
		createdBy: null,
		expiresAt: new Date(Date.now() + validForMs),
		purpose: 'invite',
		tokenHash,
		userId,
	});
	return token;
}

/**
 * Accepts an invitation the way the invitation page does: with a POST from the app's origin. Each
 * call comes from its own client address, so the rate limit stays out of the tests that do not
 * test it.
 *
 * @param app - The app under test.
 * @param token - The token from the link's fragment.
 * @returns The response.
 */
async function accept(app: TestApp, token: string): Promise<request.Response> {
	return authPost(app, API_PATHS.acceptInvitation)
		.set('X-Forwarded-For', clientAddress())
		.send({ token });
}

/**
 * @param app - The app under test.
 * @param token - The token of an invitation.
 * @returns When the invitation was used, or `null`.
 */
async function usedAt(app: TestApp, token: string): Promise<Date | null> {
	const [row] = await app
		.get<Db>(DB)
		.select({ usedAt: invitations.usedAt })
		.from(invitations)
		.where(eq(invitations.tokenHash, hashInvitationToken(token)));
	return row.usedAt;
}

/**
 * @param repository - The repository.
 * @param userId - The person.
 * @param expiresAt - When the link expires.
 * @returns The hash of the new link's token.
 */
async function create(
	repository: InvitationsRepository,
	userId: string,
	expiresAt: Readonly<Date>,
): Promise<string> {
	const { tokenHash } = createInvitationToken();
	await repository.create({ createdBy: null, expiresAt, purpose: 'invite', tokenHash, userId });
	return tokenHash;
}

describe('invitation tokens', () => {
	it('creates 32 random bytes as base64url and stores their SHA-256', () => {
		const first = createInvitationToken();
		const second = createInvitationToken();

		expect(first.token).toMatch(/^[\w-]{43}$/u);
		expect(Buffer.from(first.token, 'base64url')).toHaveLength(32);
		expect(first.tokenHash).toBe(createHash('sha256').update(first.token).digest('hex'));
		expect(hashInvitationToken(first.token)).toBe(first.tokenHash);
		expect(second.token).not.toBe(first.token);
	});

	it('puts the token into the fragment of the link', () => {
		expect(invitationLink('https://beirat.example.org', 'abc')).toBe(
			'https://beirat.example.org/einladung#abc',
		);
		expect(INVITATION_VALIDITY_DAYS).toBe(7);
	});
});

describe('accepting an invitation (POST /api/auth/invitation/accept)', () => {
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
	});

	it('accepting a valid link signs the person in', async () => {
		const current = await start();
		const user = await createUser(current);
		const db = current.get<Db>(DB);
		await db.update(users).set({ emailVerified: false }).where(eq(users.id, user.id));
		const res = await accept(current, await invite(current, user.id));

		expect(answerOf(res)).toStrictEqual({
			body: { ok: true },
			status: 200,
		});
		expect(setCookies(res)).toMatch(/wg\.session_token=.*HttpOnly/u);

		const me = await request(current.getHttpServer())
			.get(API_PATHS.me)
			.set('Cookie', cookieHeader(res));

		// The setup is still open: the person has no sign-in method yet.
		expect(answerOf(me)).toMatchObject({
			body: { id: user.id, setupComplete: false },
			status: 200,
		});

		const [row] = await db
			.select({ emailVerified: users.emailVerified })
			.from(users)
			.where(eq(users.id, user.id));

		expect(row.emailVerified).toBe(true);
	});

	it('a link works only once', async () => {
		const current = await start();
		const user = await createUser(current);
		const token = await invite(current, user.id);
		const first = await accept(current, token);
		const second = await accept(current, token);

		expect(first.status).toBe(200);
		expect({ ...answerOf(second), cookies: setCookies(second) }).toMatchObject({
			body: INVITATION_INVALID,
			cookies: '',
			status: 400,
		});

		const me = await request(current.getHttpServer())
			.get(API_PATHS.me)
			.set('Cookie', cookieHeader(first));

		expect(me.status).toBe(200);
	});

	it('an expired link is refused', async () => {
		const current = await start();
		const user = await createUser(current);
		const res = await accept(current, await invite(current, user.id, -MINUTE_MS));

		expect(res.status).toBe(400);
		expect(res.body).toMatchObject(INVITATION_INVALID);
		await expect(listSessionIds(current, user.id)).resolves.toStrictEqual([]);
	});

	it('a newer link replaces the older one', async () => {
		const current = await start();
		const user = await createUser(current);
		const older = await invite(current, user.id);
		const newer = await invite(current, user.id);
		const olderRes = await accept(current, older);
		const newerRes = await accept(current, newer);

		expect(olderRes.status).toBe(400);
		expect(olderRes.body).toMatchObject(INVITATION_INVALID);
		expect(newerRes.status).toBe(200);
	});

	it('a deactivated person cannot accept', async () => {
		const current = await start();
		const user = await createUser(current, { deactivated: true });
		const token = await invite(current, user.id);
		const res = await accept(current, token);

		expect(res.status).toBe(400);
		expect(res.body).toMatchObject(INVITATION_INVALID);
		expect(setCookies(res)).toBe('');
		await expect(listSessionIds(current, user.id)).resolves.toStrictEqual([]);
		await expect(usedAt(current, token)).resolves.toBeNull();
	});

	it('opening the link changes nothing', async () => {
		const current = await start();
		const user = await createUser(current);
		const token = await invite(current, user.id);
		// What a mail scanner or a link preview could send: a GET, with or without the token.
		const plain = await request(current.getHttpServer()).get(API_PATHS.acceptInvitation);
		const withToken = await request(current.getHttpServer())
			.get(API_PATHS.acceptInvitation)
			.query({ token });

		expect(plain.status).not.toBe(200);
		expect(withToken.status).not.toBe(200);
		expect(setCookies(withToken)).toBe('');
		await expect(usedAt(current, token)).resolves.toBeNull();
		await expect(listSessionIds(current, user.id)).resolves.toStrictEqual([]);
	});

	it('an invalid link does not say why', async () => {
		const current = await start();
		const user = await createUser(current);
		const used = await invite(current, user.id);
		await accept(current, used);
		const other = await createUser(current);
		const expired = await invite(current, other.id, -MINUTE_MS);
		const third = await createUser(current);
		const revoked = await invite(current, third.id);
		await invite(current, third.id);
		const deactivated = await createUser(current, { deactivated: true });
		const ofDeactivated = await invite(current, deactivated.id);
		const unknown = createInvitationToken().token;
		const answers = [
			await accept(current, unknown),
			await accept(current, used),
			await accept(current, expired),
			await accept(current, revoked),
			await accept(current, ofDeactivated),
			// Not even the format of the token is a different answer.
			await accept(current, 'zu-kurz'),
		];

		for (const res of answers) {
			expect(res.status).toBe(400);
			expect(res.text).toBe(answers[0].text);
		}

		expect(answers[0].body).toMatchObject(INVITATION_INVALID);
	});

	it('stores only the hash', async () => {
		const current = await start();
		const user = await createUser(current);
		const token = await invite(current, user.id);
		const [row] = await current
			.get<Db>(DB)
			.select({ tokenHash: invitations.tokenHash })
			.from(invitations)
			.where(eq(invitations.userId, user.id));

		expect(row.tokenHash).toBe(hashInvitationToken(token));
		expect(row.tokenHash).not.toBe(token);
	});

	it('limits guessing', async () => {
		const current = await start();
		const attempt = async (address: string): Promise<number> => {
			const res = await authPost(current, API_PATHS.acceptInvitation)
				.set('X-Forwarded-For', address)
				.send({ token: createInvitationToken().token });
			return res.status;
		};
		const statuses: number[] = [];
		for (let index = 0; index <= ATTEMPTS_PER_MINUTE; index += 1) {
			// oxlint-disable-next-line no-await-in-loop -- one after the other, like an attacker
			statuses.push(await attempt('203.0.113.7'));
		}

		expect(statuses).toStrictEqual([400, 400, 400, 400, 400, 429]);
		await expect(attempt('203.0.113.8')).resolves.toBe(400);
	});

	it('refuses an accept from another site', async () => {
		const current = await start();
		const user = await createUser(current);
		const token = await invite(current, user.id);
		const res = await request(current.getHttpServer())
			.post(API_PATHS.acceptInvitation)
			.set('Origin', EVIL_ORIGIN)
			.send({ token });

		expect(res.status).toBe(403);
		expect(setCookies(res)).toBe('');
		await expect(usedAt(current, token)).resolves.toBeNull();
	});
});

describe('invitations repository', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	/**
	 * Starts the app and keeps it, so that the test can close it.
	 *
	 * @returns The repository on the app's database, and a new person.
	 */
	async function setUp(): Promise<{ repository: InvitationsRepository; userId: string }> {
		const current = await createTestApp();
		app = current;
		const user = await createUser(current);
		return { repository: createInvitationsRepository(current.get<Db>(DB)), userId: user.id };
	}

	it('finds the open invitation until it expires or is revoked', async () => {
		const { repository, userId } = await setUp();
		const expiresAt = new Date(Date.now() + INVITATION_VALIDITY_DAYS * DAY_MS);
		const afterExpiry = new Date(expiresAt.getTime() + MINUTE_MS);
		const tokenHash = await create(repository, userId, expiresAt);

		await expect(repository.findOpen(userId, new Date())).resolves.toStrictEqual({ expiresAt });
		await expect(repository.findOpen(userId, afterExpiry)).resolves.toBeNull();

		await repository.revokeOpen(userId);

		await expect(repository.findOpen(userId, new Date())).resolves.toBeNull();
		await expect(repository.consume(tokenHash, new Date())).resolves.toBeNull();
	});

	it('uses a link up once', async () => {
		const { repository, userId } = await setUp();
		const tokenHash = await create(repository, userId, new Date(Date.now() + DAY_MS));

		await expect(repository.consume(tokenHash, new Date())).resolves.toBe(userId);
		await expect(repository.findOpen(userId, new Date())).resolves.toBeNull();
		await expect(repository.consume(tokenHash, new Date())).resolves.toBeNull();
	});
});
