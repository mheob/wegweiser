import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { buildAuthOptions } from '#/auth/auth';
import type { AppConfig } from '#/config';
import { passkeys, users } from '#/db/schema';
import { ProbeController } from '#test/probe.controller';
import { TEST_CONFIG, createTestApp, type TestApp } from '#test/test-app';
import { createTestDb } from '#test/test-db';
import { authPost, createUser, listSessionIds } from '#test/users';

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

/**
 * The `Set-Cookie` headers of a response as one string.
 *
 * @param res - The response.
 * @param res.headers - Its headers.
 * @returns All cookies, or an empty string.
 */
function setCookies({ headers }: { readonly headers: unknown }): string {
	const header: unknown =
		typeof headers === 'object' && headers !== null && 'set-cookie' in headers
			? headers['set-cookie']
			: undefined;
	return Array.isArray(header) ? header.join('\n') : '';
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
		const user = await createUser(app, { methods: ['password'] });
		const res = await authPost(app, SIGN_IN).send({ email: user.email, password: WRONG_PASSWORD });

		expect(res.status).toBe(401);
		expect(setCookies(res)).toBe('');
	});

	it('issues a session for the right password', async () => {
		app = await createTestApp();
		const user = await createUser(app, { methods: ['password'] });
		const res = await authPost(app, SIGN_IN).send({ email: user.email, password: user.password });

		expect(res.status).toBe(200);

		const cookies = setCookies(res);

		expect(cookies).toContain('wg.session_token=');
		expect(cookies).toContain('HttpOnly');
		expect(cookies).toContain('SameSite=Lax');
	});

	it('stores ids as uuid', async () => {
		app = await createTestApp();
		const user = await createUser(app, { methods: ['password'] });
		const res = await authPost(app, SIGN_IN).send({ email: user.email, password: user.password });

		expect(res.status).toBe(200);
		expect(user.id).toMatch(UUID);

		// The session is Better Auth's own insert: Postgres generates its id.
		const sessionIds = await listSessionIds(app, user.id);

		expect(sessionIds).toHaveLength(1);
		expect(sessionIds[0]).toMatch(UUID);
	});

	it('keeps JSON bodies working for Nest routes', async () => {
		app = await createTestApp({ controllers: [ProbeController] });
		const res = await request(app.getHttpServer())
			.post('/api/probe/echo')
			.send({ name: 'Beispiel' });

		expect(res.status).toBe(201);
		expect(res.body).toStrictEqual({ name: 'Beispiel' });
	});

	it('refuses a large body', async () => {
		app = await createTestApp({ controllers: [ProbeController] });
		const res = await request(app.getHttpServer())
			.post('/api/probe/echo')
			.send({ name: 'x'.repeat(200 * 1024) });

		expect(res.status).toBe(413);
		expect(res.body).toStrictEqual({ error: 'request_failed' });
	});

	it('refuses a large body on the auth routes', async () => {
		app = await createTestApp();
		const user = await createUser(app, { methods: ['password'] });
		const large = JSON.stringify({ email: user.email, password: 'x'.repeat(LARGE_BODY_LENGTH) });
		const declared = await authPost(app, SIGN_IN)
			.set('Content-Type', 'application/json')
			.send(large);

		expect(declared.status).toBe(413);
		// Better Auth's error format `{ code, message }`, as every answer below `/api/auth`.
		expect(declared.body).toStrictEqual(PAYLOAD_TOO_LARGE);

		// Written before the end: without `Content-Length`, as `Transfer-Encoding: chunked`.
		const chunked = authPost(app, SIGN_IN).set('Content-Type', 'application/json');
		chunked.write(large);
		const res = await chunked;

		expect(res.status).toBe(413);
		expect(res.body).toStrictEqual(PAYLOAD_TOO_LARGE);

		const normal = await authPost(app, SIGN_IN).send({
			email: user.email,
			password: user.password,
		});

		expect(normal.status).toBe(200);
	});

	it('reads a chunked body within the limit', async () => {
		app = await createTestApp();
		const user = await createUser(app, { methods: ['password'] });
		const chunked = authPost(app, SIGN_IN).set('Content-Type', 'application/json');
		chunked.write(JSON.stringify({ email: user.email, password: user.password }));
		const res = await chunked;

		expect(res.status).toBe(200);
		expect(setCookies(res)).toContain('wg.session_token=');
	});

	it('limits repeated password attempts', async () => {
		const current = await createTestApp();
		app = current;
		const user = await createUser(current, { methods: ['password'] });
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
