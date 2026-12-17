import { betterAuth } from 'better-auth';
import type request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { buildAuthOptions } from '#/auth/auth';
import { DB, type Db } from '#/db/client';
import { TEST_CONFIG, createTestApp, type TestApp } from '#test/test-app';
import { currentCode } from '#test/totp';
import {
	answerOf,
	authPost,
	clientAddress,
	cookieHeader,
	createUser,
	listSessionIds,
	setCookies,
} from '#test/users';

const SIGN_IN = '/api/auth/sign-in/email';
const SIGN_OUT = '/api/auth/sign-out';
// Every route that verifies a second factor takes `trustDevice`.
const VERIFY_ROUTES = [
	'/api/auth/two-factor/verify-totp',
	'/api/auth/two-factor/verify-otp',
	'/api/auth/two-factor/verify-backup-code',
];
// No session, and no cookie of a trusted device.
const REFUSED = { body: { code: 'TRUST_DEVICE_DISABLED' }, cookies: '', status: 400 };

/**
 * Starts a POST below `/api/auth` from a client address of its own, so that Better Auth's rate
 * limits stay out of these tests.
 *
 * @param app - The app under test.
 * @param path - The full path.
 * @param cookie - The `Cookie` header.
 * @returns The supertest request, to add a body to.
 */
function post(app: TestApp, path: string, cookie = ''): request.Test {
	return authPost(app, path).set('X-Forwarded-For', clientAddress()).set('Cookie', cookie);
}

/**
 * @param cookies - `Set-Cookie` headers.
 * @returns The cookie of a trusted device among them, as `name=value`.
 */
function trustDeviceCookieOf(cookies: readonly string[]): string {
	const pair = cookies
		.map((line) => line.split(';', 1)[0])
		.find((p) => p.includes('trust_device='));
	if (pair === undefined) throw new TypeError('Better Auth set no cookie of a trusted device');
	return pair;
}

describe('trusted devices', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	/**
	 * Starts the app and keeps it, so that the test can close it.
	 *
	 * @returns The initialized app.
	 */
	async function start(): Promise<TestApp> {
		app = await createTestApp();
		return app;
	}

	it('remembers no device: every password sign-in asks for the code', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['password', 'totp'] });
		const credentials = { email: user.email, password: String(user.password) };
		const pending = cookieHeader(await post(current, SIGN_IN).send(credentials));
		const refused = await Promise.all(
			VERIFY_ROUTES.map(async (path) =>
				post(current, path, pending).send({ code: currentCode(user), trustDevice: true }),
			),
		);

		const answers = [];
		for (const res of refused) answers.push({ ...answerOf(res), cookies: setCookies(res) });

		expect(answers).toMatchObject([REFUSED, REFUSED, REFUSED]);

		const verified = await post(current, VERIFY_ROUTES[0], pending).send({
			code: currentCode(user),
		});
		const signedOut = await post(current, SIGN_OUT, cookieHeader(verified)).send({});
		// With every cookie the browser holds by now.
		const again = await post(current, SIGN_IN, cookieHeader(signedOut)).send(credentials);

		expect(answerOf(again)).toMatchObject({ body: { twoFactorRedirect: true }, status: 200 });
		expect(setCookies(again)).not.toMatch(/session_token=[^;]/u);
	});

	it('ignores the cookie of a device trusted earlier', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['password', 'totp'] });
		const credentials = { email: user.email, password: String(user.password) };
		// The same Better Auth on the same database, without the app's rules: it still trusts a device,
		// as the app did before it refused to.
		const earlier = betterAuth({
			...buildAuthOptions({ config: TEST_CONFIG, db: current.get<Db>(DB), testUtils: true }),
			hooks: {},
		});
		const pending = cookieHeader(await post(current, SIGN_IN).send(credentials));
		const trusted = await earlier.api.verifyTOTP({
			body: { code: currentCode(user), trustDevice: true },
			headers: new Headers({ cookie: pending }),
			returnHeaders: true,
		});
		// Without the app's rules, the cookie skips the code: a session at once, and a new cookie, as
		// Better Auth replaces it at each use.
		const firstCookie = trustDeviceCookieOf(trusted.headers.getSetCookie());
		const skipped = await earlier.api.signInEmail({
			body: credentials,
			headers: new Headers({ cookie: firstCookie }),
			returnHeaders: true,
		});

		expect(skipped.response.token).toBeTypeOf('string');

		const trustDevice = trustDeviceCookieOf(skipped.headers.getSetCookie());
		const res = await post(current, SIGN_IN, trustDevice).send(credentials);

		expect(answerOf(res)).toMatchObject({ body: { twoFactorRedirect: true }, status: 200 });
		// The two sessions of `earlier`, none of the app's.
		await expect(listSessionIds(current, user.id)).resolves.toHaveLength(2);
	});
});
