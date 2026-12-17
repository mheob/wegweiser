import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { GuardProbeController } from '#test/guard-probe.controller';
import { createTestApp, type TestApp } from '#test/test-app';
import { createUser, signInAs, writeRequest } from '#test/users';

const EVIL_ORIGIN = 'https://evil.example';
const CLOSED = '/api/guard-probe/closed';
const FORBIDDEN = { error: 'forbidden' };
const PASSED = { passed: true };

/**
 * Signs in a set-up person, so that only the origin decides.
 *
 * @param app - The app under test.
 * @returns The `Cookie` header of the session.
 */
async function signedIn(app: TestApp): Promise<string> {
	const user = await createUser(app, { methods: ['passkey'] });
	return signInAs(app, user.id);
}

describe('origin guard', () => {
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
	});

	it('refuses a cross-site write', async () => {
		const current = await start();
		const cookie = await signedIn(current);
		const evil = await request(current.getHttpServer())
			.post(CLOSED)
			.set('Origin', EVIL_ORIGIN)
			.set('Cookie', cookie);
		const own = await writeRequest(current, 'post', CLOSED).set('Cookie', cookie);

		expect(evil.status).toBe(403);
		expect(evil.body).toStrictEqual(FORBIDDEN);
		expect(own.status).toBe(201);
		expect(own.body).toStrictEqual(PASSED);
	});

	// 403, not 401: the origin guard runs before the session guard.
	it('checks the origin before the session', async () => {
		const current = await start();
		const res = await request(current.getHttpServer()).post(CLOSED).set('Origin', EVIL_ORIGIN);

		expect(res.status).toBe(403);
		expect(res.body).toStrictEqual(FORBIDDEN);
	});

	it('decides by Sec-Fetch-Site without an origin', async () => {
		const current = await start();
		const cookie = await signedIn(current);
		const post = (): request.Test =>
			request(current.getHttpServer()).post(CLOSED).set('Cookie', cookie);
		const crossSite = await post().set('Sec-Fetch-Site', 'cross-site');
		const sameOrigin = await post().set('Sec-Fetch-Site', 'same-origin');
		const neither = await post();

		expect(crossSite.status).toBe(403);
		expect(crossSite.body).toStrictEqual(FORBIDDEN);
		expect(sameOrigin.status).toBe(201);
		expect(neither.status).toBe(403);
		expect(neither.body).toStrictEqual(FORBIDDEN);
	});

	it('covers public routes', async () => {
		const current = await start();
		const server = current.getHttpServer();
		const evil = await request(server).post('/api/guard-probe/public').set('Origin', EVIL_ORIGIN);
		const own = await writeRequest(current, 'post', '/api/guard-probe/public');

		expect(evil.status).toBe(403);
		expect(evil.body).toStrictEqual(FORBIDDEN);
		expect(own.status).toBe(201);
	});

	it('lets reads through from any origin', async () => {
		const current = await start();
		const res = await request(current.getHttpServer())
			.get('/api/guard-probe/open')
			.set('Origin', EVIL_ORIGIN);

		expect(res.status).toBe(200);
	});

	it("leaves /api/auth to Better Auth's own origin check", async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['password'] });
		const res = await request(current.getHttpServer())
			.post('/api/auth/sign-in/email')
			.set('Origin', EVIL_ORIGIN)
			.send({ email: user.email, password: user.password });

		expect(res.status).toBe(403);
		// Better Auth's own format, as every answer below `/api/auth`.
		expect(res.body).toMatchObject({ code: 'INVALID_ORIGIN' });
	});
});
