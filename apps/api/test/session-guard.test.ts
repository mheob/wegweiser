import { Logger } from '@nestjs/common';
import { API_PATHS } from '@wegweiser/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { AUTH, type Auth } from '#/auth/auth';
import { DB, type Db } from '#/db/client';
import { sessions, users } from '#/db/schema';
import { GuardProbeController } from '#test/guard-probe.controller';
import { createTestApp, type TestApp } from '#test/test-app';
import { createUser, setCookies, signInAs } from '#test/users';

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
// The session lifetime of `buildAuthOptions`.
const SESSION_DAYS = 30;
// Better Auth renews a session once it is a day old: as if it had been issued two days ago.
const RENEWAL_DUE_DAYS = 28;

const UNAUTHENTICATED = { error: 'unauthenticated' };
const SETUP_REQUIRED = { error: 'setup_required' };
const FORBIDDEN = { error: 'forbidden' };
const PASSED = { passed: true };

/**
 * When a person's only session ends.
 *
 * @param app - The app under test.
 * @param userId - The person.
 * @returns `expires_at` of the session, in milliseconds since the epoch.
 */
async function sessionExpiry(app: TestApp, userId: string): Promise<number> {
	const [session] = await app
		.get<Db>(DB)
		.select({ expiresAt: sessions.expiresAt })
		.from(sessions)
		.where(eq(sessions.userId, userId));
	return session.expiresAt.getTime();
}

/**
 * Moves a person's session to where Better Auth renews it, as if it had been issued two days ago.
 * Better Auth renews by `expires_at`, not by `updated_at`.
 *
 * @param app - The app under test.
 * @param userId - The person.
 */
async function makeRenewalDue(app: TestApp, userId: string): Promise<void> {
	await app
		.get<Db>(DB)
		.update(sessions)
		.set({ expiresAt: new Date(Date.now() + RENEWAL_DUE_DAYS * DAY_MS) })
		.where(eq(sessions.userId, userId));
}

/**
 * A GET below `/api/guard-probe`.
 *
 * @param app - The app under test.
 * @param route - The probe route, for example `closed`.
 * @param cookie - The `Cookie` header of a session, if any.
 * @returns The response.
 */
async function probe(app: TestApp, route: string, cookie?: string): Promise<request.Response> {
	const req = request(app.getHttpServer()).get(`/api/guard-probe/${route}`);
	return cookie === undefined ? req : req.set('Cookie', cookie);
}

describe('session guard', () => {
	let app: TestApp | undefined;

	/**
	 * Starts the app with the probe routes and keeps it, so that the test can close it.
	 *
	 * @returns The initialized app.
	 */
	async function start(): Promise<TestApp> {
		app = await createTestApp({ controllers: [GuardProbeController] });
		return app;
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
		vi.restoreAllMocks();
	});

	it('lets public routes through', async () => {
		const current = await start();
		const open = await probe(current, 'open');
		const health = await request(current.getHttpServer()).get(API_PATHS.health);

		expect(open.status).toBe(200);
		expect(open.body).toStrictEqual(PASSED);
		expect(health.status).toBe(200);
	});

	it('answers 401 without a session', async () => {
		const current = await start();
		const res = await probe(current, 'closed');

		expect(res.status).toBe(401);
		expect(res.body).toStrictEqual(UNAUTHENTICATED);
	});

	it('answers 401 for an unknown session cookie', async () => {
		const current = await start();
		const res = await probe(current, 'closed', 'wg.session_token=unknown.token');

		expect(res.status).toBe(401);
		expect(res.body).toStrictEqual(UNAUTHENTICATED);
	});

	it('answers 403 while setup is open', async () => {
		const current = await start();
		const user = await createUser(current);
		const cookie = await signInAs(current, user.id);
		const closed = await probe(current, 'closed', cookie);
		const setup = await probe(current, 'setup', cookie);

		expect(closed.status).toBe(403);
		expect(closed.body).toStrictEqual(SETUP_REQUIRED);
		expect(setup.status).toBe(200);
		expect(setup.body).toStrictEqual(PASSED);
	});

	it('lets a set-up person through', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['passkey'] });
		const cookie = await signInAs(current, user.id);
		const res = await probe(current, 'closed', cookie);

		expect(res.status).toBe(200);
		// `@CurrentPrincipal()` hands the route what the guard found.
		expect(res.body).toStrictEqual({ roles: ['board'], setupComplete: true, userId: user.id });
	});

	it('checks app permissions', async () => {
		const current = await start();
		const board = await createUser(current, { methods: ['passkey'], roles: ['board'] });
		const admin = await createUser(current, { methods: ['passkey'], roles: ['admin'] });
		const boardRes = await probe(current, 'admin', await signInAs(current, board.id));
		const adminRes = await probe(current, 'admin', await signInAs(current, admin.id));

		expect(boardRes.status).toBe(403);
		expect(boardRes.body).toStrictEqual(FORBIDDEN);
		expect(adminRes.status).toBe(200);
		expect(adminRes.body).toStrictEqual(PASSED);
	});

	it("refuses a deactivated person's session", async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['passkey'] });
		const cookie = await signInAs(current, user.id);
		await current
			.get<Db>(DB)
			.update(users)
			.set({ deactivatedAt: new Date() })
			.where(eq(users.id, user.id));
		const res = await probe(current, 'closed', cookie);

		expect(res.status).toBe(401);
		expect(res.body).toStrictEqual(UNAUTHENTICATED);
	});

	it('keeps a session for 30 days without renewing it on every request', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['passkey'] });
		const cookie = await signInAs(current, user.id);

		expect(
			Math.abs((await sessionExpiry(current, user.id)) - (Date.now() + SESSION_DAYS * DAY_MS)),
		).toBeLessThan(MINUTE_MS);

		const res = await probe(current, 'closed', cookie);

		expect(res.status).toBe(200);
		expect(setCookies(res)).toBe('');
	});

	it('passes renewed session cookies on', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['passkey'] });
		const cookie = await signInAs(current, user.id);
		await makeRenewalDue(current, user.id);
		const res = await probe(current, 'closed', cookie);

		expect(res.status).toBe(200);
		expect(setCookies(res)).toContain('wg.session_token=');
		expect(
			Math.abs((await sessionExpiry(current, user.id)) - (Date.now() + SESSION_DAYS * DAY_MS)),
		).toBeLessThan(MINUTE_MS);
	});

	it('answers 401 when the session ends while Better Auth renews it', async () => {
		const logError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {
			// Nothing to log: an ended session is no internal error.
		});
		const current = await start();
		const user = await createUser(current, { methods: ['passkey'] });
		const cookie = await signInAs(current, user.id);
		await makeRenewalDue(current, user.id);
		// As if an admin deactivated the person between Better Auth's lookup and its renewal.
		const { internalAdapter } = await current.get<Auth>(AUTH).$context;
		vi.spyOn(internalAdapter, 'updateSession').mockResolvedValue(null);
		const res = await probe(current, 'closed', cookie);

		expect(res.status).toBe(401);
		expect(res.body).toStrictEqual(UNAUTHENTICATED);
		expect(logError).not.toHaveBeenCalled();
	});
});
