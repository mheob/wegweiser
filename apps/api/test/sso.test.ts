import { API_PATHS, meResponseSchema } from '@wegweiser/shared';
import { symmetricDecrypt } from 'better-auth/crypto';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';

import { buildAuthOptions } from '#/auth/auth';
import type { AppConfig, SsoConfig } from '#/config';
import { DB, type Db } from '#/db/client';
import { accounts, sessions, users } from '#/db/schema';
import { captureLogs } from '#test/logs';
import { TEST_CONFIG, createTestApp, type TestApp } from '#test/test-app';
import { createTestDb } from '#test/test-db';
import {
	answerOf,
	authPost,
	clientAddress,
	cookieHeader,
	createUser,
	listSessionIds,
	signInAs,
} from '#test/users';

// The last unlinked account is refused by the keep-a-method rule; `second-factor.test.ts` covers it
// ("the last linked account or password cannot be unlinked"). Better Auth 1.7.30 names the account
// of `/unlink-account` by its row id, not by its provider.

const DAY_MS = 86_400_000;
const HOUR_SECONDS = 3600;
const SIGN_IN_SOCIAL = '/api/auth/sign-in/social';
const LINK_SOCIAL = '/api/auth/link-social';
// Better Auth's routes that hand out or use the stored provider tokens.
const GET_ACCESS_TOKEN = '/api/auth/get-access-token';
const REFRESH_TOKEN_ROUTE = '/api/auth/refresh-token';
const ACCOUNT_INFO = '/api/auth/account-info';
const GOOGLE_CALLBACK = '/api/auth/callback/google';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const SIGN_IN_ERROR = '/anmelden?fehler=sso';
const SECURITY_PAGE = '/einstellungen/sicherheit';
const SETUP_PAGE = '/einrichten';
// Invented test credentials, never real ones.
const GOOGLE = { clientId: 'test-google', clientSecret: 'test-google-secret' };
const MICROSOFT = { clientId: 'test-microsoft', clientSecret: 'test-microsoft-secret' };
const BOTH: SsoConfig = { google: GOOGLE, microsoft: MICROSOFT };
// What the stubbed token endpoint hands out: an authorization code and tokens of Google's shape.
const CODE = 'test-authorization-code';
const ACCESS_TOKEN = 'test-google-access-token';
const REFRESH_TOKEN = 'test-google-refresh-token';
// Google's subject ids are long numbers.
const GOOGLE_SUB = '104857600000000000001';
const OTHER_SUB = '104857600000000000002';

const flowSchema = z.object({ redirect: z.literal(true), url: z.url() });

/** The identity Google confirms in the id token. */
interface GoogleIdentity {
	readonly sub: string;
	readonly email: string;
	readonly name: string;
}

/** A started OAuth flow: the `state` Google would send back and the cookies of the browser. */
interface Flow {
	readonly state: string;
	readonly cookie: string;
}

/**
 * Starts a POST below `/api/auth` from a client address of its own, so that Better Auth's rate limits
 * stay out of these tests.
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
 * @param value - A part of a JWT.
 * @returns The part in Base64url.
 */
function part(value: object): string {
	return Buffer.from(JSON.stringify(value)).toString('base64url');
}

/**
 * An id token as Google's token endpoint returns it. Better Auth decodes it without checking the
 * signature: it came straight from Google over TLS. So the stub needs no key.
 *
 * @param identity - Who Google confirms.
 * @returns The token.
 */
function idTokenOf(identity: GoogleIdentity): string {
	const now = Math.floor(Date.now() / 1000);
	const claims = {
		aud: GOOGLE.clientId,
		email: identity.email,
		email_verified: true,
		exp: now + HOUR_SECONDS,
		iat: now,
		iss: 'https://accounts.google.com',
		name: identity.name,
		sub: identity.sub,
	};
	return `${part({ alg: 'RS256', kid: 'test', typ: 'JWT' })}.${part(claims)}.${part({ unsigned: true })}`;
}

/**
 * @param input - The first argument of `fetch`.
 * @returns The URL it requests.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- fetch's own argument type
function urlOf(input: RequestInfo | URL): string {
	return input instanceof Request ? input.url : String(input);
}

/**
 * Replaces Google's token endpoint, and only it: every other request goes out as before.
 *
 * @param identity - Who Google confirms for the code.
 * @returns The spy, to see the exchange of the code.
 */
// oxlint-disable-next-line typescript/explicit-function-return-type, typescript/explicit-module-boundary-types -- Vitest's spy type
function stubGoogle(identity: GoogleIdentity) {
	const passThrough = globalThis.fetch;
	return (
		vi
			.spyOn(globalThis, 'fetch')
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- fetch's own argument types
			.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
				if (urlOf(input) !== GOOGLE_TOKEN_ENDPOINT) return passThrough(input, init);
				return Response.json({
					access_token: ACCESS_TOKEN,
					expires_in: HOUR_SECONDS,
					id_token: idTokenOf(identity),
					refresh_token: REFRESH_TOKEN,
					scope: 'openid email profile',
					token_type: 'Bearer',
				});
			})
	);
}

/**
 * Starts a sign-in or a link the way the web app does.
 *
 * @param res - The answer of `/sign-in/social` or `/link-social`.
 * @param cookie - The cookies the browser already has, such as a session.
 * @returns The `state` of the provider URL and every cookie of the browser.
 */
function flowOf(res: { readonly body: unknown; readonly headers: unknown }, cookie?: string): Flow {
	const { url } = flowSchema.parse(res.body);
	const state = new URL(url).searchParams.get('state');
	if (state === null) throw new Error('The provider URL has no state');
	const cookies = [cookie, cookieHeader(res)].filter(
		(value) => value !== undefined && value !== '',
	);
	return { cookie: cookies.join('; '), state };
}

/**
 * Starts a Google sign-in as the sign-in page does.
 *
 * @param app - The app under test.
 * @param body - More of the body, such as `requestSignUp`.
 * @returns The flow.
 */
async function startSignIn(app: TestApp, body: object = {}): Promise<Flow> {
	const res = await post(app, SIGN_IN_SOCIAL).send({
		callbackURL: '/',
		errorCallbackURL: SIGN_IN_ERROR,
		provider: 'google',
		...body,
	});
	return flowOf(res);
}

/**
 * Starts linking a Google account as the security page (or the setup page) does.
 *
 * @param app - The app under test.
 * @param session - The `Cookie` header of the person's session.
 * @param page - The page Google returns to.
 * @returns The flow.
 */
async function startLink(app: TestApp, session: string, page = SECURITY_PAGE): Promise<Flow> {
	const res = await post(app, LINK_SOCIAL, session).send({
		callbackURL: `${page}?verknuepft=1`,
		errorCallbackURL: `${page}?fehler=sso`,
		provider: 'google',
	});
	return flowOf(res, session);
}

/**
 * Returns from Google to the app, as the browser does after the person chose an account.
 *
 * @param app - The app under test.
 * @param flow - The flow.
 * @returns The app's answer.
 */
async function returnFromGoogle(app: TestApp, flow: Flow): Promise<request.Response> {
	return request(app.getHttpServer())
		.get(GOOGLE_CALLBACK)
		.query({ code: CODE, state: flow.state })
		.set('Cookie', flow.cookie);
}

/**
 * Links a Google account to a person directly, as if they had linked it before.
 *
 * @param app - The app under test.
 * @param userId - The person.
 * @param sub - Google's id of the account.
 */
async function linkGoogle(app: TestApp, userId: string, sub: string): Promise<void> {
	await app.get<Db>(DB).insert(accounts).values({ accountId: sub, providerId: 'google', userId });
}

/**
 * @param app - The app under test.
 * @param providerId - `google` or `microsoft`.
 * @returns The account rows of that provider, with the person they belong to.
 */
async function accountsOf(
	app: TestApp,
	providerId: string,
): Promise<{ accountId: string; userId: string }[]> {
	return app
		.get<Db>(DB)
		.select({ accountId: accounts.accountId, userId: accounts.userId })
		.from(accounts)
		.where(eq(accounts.providerId, providerId));
}

/**
 * @param app - The app under test.
 * @param userId - The person.
 * @returns The provider tokens of the person's one Google account, as they are in the database.
 */
async function storedGoogleTokens(
	app: TestApp,
	userId: string,
): Promise<{ accessToken: string; refreshToken: string }> {
	const rows = await app
		.get<Db>(DB)
		.select({ accessToken: accounts.accessToken, refreshToken: accounts.refreshToken })
		.from(accounts)
		.where(and(eq(accounts.userId, userId), eq(accounts.providerId, 'google')));
	if (rows.length !== 1) throw new Error('Expected one Google account');
	const [{ accessToken, refreshToken }] = rows;
	if (accessToken === null || refreshToken === null) throw new Error('Expected stored tokens');
	return { accessToken, refreshToken };
}

/**
 * @param app - The app under test.
 * @returns The number of people.
 */
async function countUsers(app: TestApp): Promise<number> {
	const rows = await app.get<Db>(DB).select({ id: users.id }).from(users);
	return rows.length;
}

/**
 * @param res - A redirect.
 * @returns Where it points, and whether it sets a session cookie.
 */
function redirectOf(res: {
	readonly headers: Readonly<Record<string, unknown>>;
	readonly status: number;
}): { location: unknown; session: boolean; status: number } {
	return {
		location: res.headers.location,
		session: cookieHeader(res).includes('wg.session_token='),
		status: res.status,
	};
}

describe('sign-in with google and microsoft', () => {
	let app: TestApp | undefined;

	/**
	 * Starts the app with the given providers and keeps it, so that the test can close it.
	 *
	 * @param sso - The configured providers.
	 * @returns The initialized app.
	 */
	async function start(sso: SsoConfig = BOTH): Promise<TestApp> {
		app = await createTestApp({ config: { sso } });
		return app;
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
		vi.restoreAllMocks();
	});

	it('starts the Google flow with the right callback', async () => {
		const current = await start();
		const res = await post(current, SIGN_IN_SOCIAL).send({ callbackURL: '/', provider: 'google' });
		const url = new URL(flowSchema.parse(res.body).url);

		expect({
			host: url.host,
			prompt: url.searchParams.get('prompt'),
			redirectUri: url.searchParams.get('redirect_uri'),
		}).toStrictEqual({
			host: 'accounts.google.com',
			prompt: 'select_account',
			redirectUri: 'http://localhost:3000/api/auth/callback/google',
		});
	});

	it("uses Microsoft's common tenant", async () => {
		const current = await start();
		const res = await post(current, SIGN_IN_SOCIAL).send({
			callbackURL: '/',
			provider: 'microsoft',
		});
		const url = new URL(flowSchema.parse(res.body).url);

		expect(url.pathname).toContain('/common/oauth2/v2.0/authorize');
		expect(url.searchParams.get('prompt')).toBe('select_account');
		// No `offline_access` (no refresh token) and no `User.Read` (the app never calls Graph).
		expect(url.searchParams.get('scope')).toBe('openid profile email');
	});

	it('offers only configured providers', async () => {
		const current = await start({ google: GOOGLE });
		const res = await post(current, SIGN_IN_SOCIAL).send({
			callbackURL: '/',
			provider: 'microsoft',
		});

		expect(res.status).toBe(404);
		expect(res.body).not.toHaveProperty('url');
	});

	it('never signs up or links by e-mail, and never takes over name or e-mail', async () => {
		const config: AppConfig = { ...TEST_CONFIG, sso: BOTH };
		const options = buildAuthOptions({ config, db: await createTestDb() });
		const { google, microsoft } = options.socialProviders;
		const none = buildAuthOptions({ config: TEST_CONFIG, db: await createTestDb() });

		expect({ google, microsoft }).toStrictEqual({
			google: {
				...GOOGLE,
				disableImplicitSignUp: true,
				disableSignUp: true,
				prompt: 'select_account',
			},
			microsoft: {
				...MICROSOFT,
				disableDefaultScope: true,
				disableImplicitSignUp: true,
				disableProfilePhoto: true,
				disableSignUp: true,
				prompt: 'select_account',
				scope: ['openid', 'profile', 'email'],
				tenantId: 'common',
			},
		});
		// Neither `overrideUserInfoOnSignIn` (above) nor `updateUserInfoOnLink`: a provider never
		// changes a person's name or e-mail address.
		expect(options.account).toStrictEqual({
			accountLinking: {
				allowDifferentEmails: true,
				disableImplicitLinking: true,
				enabled: true,
				trustedProviders: [],
			},
			encryptOAuthTokens: true,
		});
		expect(options.onAPIError).toStrictEqual({ errorURL: SIGN_IN_ERROR, throw: true });
		expect(none.socialProviders).toStrictEqual({});
	});

	it('links an account only from a session of the last day', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['passkey'] });
		const fresh = await signInAs(current, user.id);
		const allowed = await post(current, LINK_SOCIAL, fresh).send({
			callbackURL: SECURITY_PAGE,
			provider: 'google',
		});

		expect(flowSchema.safeParse(allowed.body).success).toBe(true);

		await current
			.get<Db>(DB)
			.update(sessions)
			.set({ createdAt: new Date(Date.now() - 2 * DAY_MS) })
			.where(eq(sessions.userId, user.id));
		const refused = await post(current, LINK_SOCIAL, fresh).send({
			callbackURL: SECURITY_PAGE,
			provider: 'google',
		});

		expect(answerOf(refused)).toMatchObject({ body: { code: 'SESSION_NOT_FRESH' }, status: 403 });
	});

	it('signs in a person whose Google account is linked, without taking over name or e-mail', async () => {
		const current = await start();
		const user = await createUser(current, { name: 'Erika Beispiel' });
		await linkGoogle(current, user.id, GOOGLE_SUB);
		const exchange = stubGoogle({
			email: 'max.muster@example.org',
			name: 'Max Muster',
			sub: GOOGLE_SUB,
		});
		const res = await returnFromGoogle(current, await startSignIn(current));

		expect(redirectOf(res)).toStrictEqual({ location: '/', session: true, status: 302 });
		// The code went to Google's token endpoint, the only request to Google.
		expect(exchange).toHaveBeenCalledOnce();
		expect(urlOf(exchange.mock.calls[0][0])).toBe(GOOGLE_TOKEN_ENDPOINT);
		await expect(listSessionIds(current, user.id)).resolves.toHaveLength(1);
		await expect(
			current
				.get<Db>(DB)
				.select({ email: users.email, name: users.name })
				.from(users)
				.where(eq(users.id, user.id)),
		).resolves.toStrictEqual([{ email: user.email, name: 'Erika Beispiel' }]);
	});

	it('never links an account by its e-mail address', async () => {
		const current = await start();
		// Invited, and the address is the one of the Google account; nothing is linked.
		const invited = await createUser(current);
		stubGoogle({ email: invited.email, name: 'Erika Beispiel', sub: GOOGLE_SUB });
		const res = await returnFromGoogle(current, await startSignIn(current));

		expect(redirectOf(res)).toStrictEqual({
			location: `${SIGN_IN_ERROR}&error=account_not_linked`,
			session: false,
			status: 302,
		});
		await expect(listSessionIds(current, invited.id)).resolves.toStrictEqual([]);
		await expect(accountsOf(current, 'google')).resolves.toStrictEqual([]);
	});

	it('gives a deactivated person no session', async () => {
		const current = await start();
		const user = await createUser(current, { deactivated: true });
		await linkGoogle(current, user.id, GOOGLE_SUB);
		stubGoogle({ email: user.email, name: 'Erika Beispiel', sub: GOOGLE_SUB });
		const res = await returnFromGoogle(current, await startSignIn(current));

		// The session rule's refusal comes back as Better Auth's redirect to the error page.
		expect(redirectOf(res)).toStrictEqual({
			location: `${SIGN_IN_ERROR}&error=UNAUTHORIZED&error_description=Unauthorized`,
			session: false,
			status: 302,
		});
		await expect(listSessionIds(current, user.id)).resolves.toStrictEqual([]);
	});

	it('never creates a person, even when the browser asks for a sign-up', async () => {
		const current = await start();
		await createUser(current);
		const before = await countUsers(current);
		stubGoogle({ email: 'paula.probe@example.org', name: 'Paula Probe', sub: GOOGLE_SUB });
		const res = await returnFromGoogle(
			current,
			await startSignIn(current, { requestSignUp: true }),
		);

		expect(redirectOf(res)).toStrictEqual({
			location: `${SIGN_IN_ERROR}&error=signup_disabled`,
			session: false,
			status: 302,
		});
		await expect(countUsers(current)).resolves.toBe(before);
		await expect(accountsOf(current, 'google')).resolves.toStrictEqual([]);
	});

	it('sends a callback without state or without its cookie to the sign-in page', async () => {
		const current = await start();
		const flow = await startSignIn(current);
		const server = current.getHttpServer();
		const withoutState = await request(server).get(GOOGLE_CALLBACK).query({ code: CODE });
		const withoutCookie = await request(server)
			.get(GOOGLE_CALLBACK)
			.query({ code: CODE, state: flow.state });

		expect([redirectOf(withoutState), redirectOf(withoutCookie)]).toStrictEqual([
			{ location: `${SIGN_IN_ERROR}&error=state_not_found`, session: false, status: 302 },
			{ location: `${SIGN_IN_ERROR}&error=state_mismatch`, session: false, status: 302 },
		]);
	});

	it('links a Google account from inside the session', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['passkey'] });
		const session = await signInAs(current, user.id);
		// Another address than the invited one: linking happens only in the person's own session.
		stubGoogle({ email: 'erika.privat@example.org', name: 'Erika Beispiel', sub: GOOGLE_SUB });
		const res = await returnFromGoogle(current, await startLink(current, session));

		expect(redirectOf(res)).toStrictEqual({
			location: `${SECURITY_PAGE}?verknuepft=1`,
			session: false,
			status: 302,
		});
		await expect(accountsOf(current, 'google')).resolves.toStrictEqual([
			{ accountId: GOOGLE_SUB, userId: user.id },
		]);
	});

	it('stores the provider tokens only encrypted with the app secret', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['passkey'] });
		const session = await signInAs(current, user.id);
		stubGoogle({ email: user.email, name: 'Erika Beispiel', sub: GOOGLE_SUB });
		await returnFromGoogle(current, await startLink(current, session));
		const stored = await storedGoogleTokens(current, user.id);
		const key = TEST_CONFIG.authSecret;

		expect(stored.accessToken).not.toContain(ACCESS_TOKEN);
		expect(stored.refreshToken).not.toContain(REFRESH_TOKEN);
		await expect(symmetricDecrypt({ data: stored.accessToken, key })).resolves.toBe(ACCESS_TOKEN);
		await expect(symmetricDecrypt({ data: stored.refreshToken, key })).resolves.toBe(REFRESH_TOKEN);
	});

	it('never hands out or uses the provider tokens', async () => {
		const current = await start();
		const user = await createUser(current, { methods: ['passkey'] });
		const session = await signInAs(current, user.id);
		stubGoogle({ email: user.email, name: 'Erika Beispiel', sub: GOOGLE_SUB });
		await returnFromGoogle(current, await startLink(current, session));
		// Better Auth names the account by its row id.
		const [{ id: accountId }] = await current
			.get<Db>(DB)
			.select({ id: accounts.id })
			.from(accounts)
			.where(and(eq(accounts.userId, user.id), eq(accounts.providerId, 'google')));
		const accessToken = await post(current, GET_ACCESS_TOKEN, session).send({ accountId });
		const refresh = await post(current, REFRESH_TOKEN_ROUTE, session).send({ accountId });
		const info = await request(current.getHttpServer())
			.get(ACCOUNT_INFO)
			.query({ accountId })
			.set('Cookie', session);

		expect([accessToken.status, refresh.status, info.status]).toStrictEqual([404, 404, 404]);
		expect([accessToken.text, refresh.text, info.text].join('\n')).not.toContain(ACCESS_TOKEN);
	});

	it('completes the setup of an invited person with a linked account', async () => {
		const current = await start();
		// No sign-in method yet: the session comes from the invitation link.
		const user = await createUser(current);
		const session = await signInAs(current, user.id);
		stubGoogle({ email: user.email, name: 'Erika Beispiel', sub: GOOGLE_SUB });
		const res = await returnFromGoogle(current, await startLink(current, session, SETUP_PAGE));
		const me = await request(current.getHttpServer()).get(API_PATHS.me).set('Cookie', session);

		expect(redirectOf(res)).toStrictEqual({
			location: `${SETUP_PAGE}?verknuepft=1`,
			session: false,
			status: 302,
		});
		expect(meResponseSchema.parse(me.body)).toMatchObject({
			methods: { passkeys: 0, password: false, sso: ['google'], totp: false },
			setupComplete: true,
		});
	});

	it("never links an account that is another person's", async () => {
		const current = await start();
		const owner = await createUser(current);
		await linkGoogle(current, owner.id, OTHER_SUB);
		const user = await createUser(current, { methods: ['passkey'] });
		stubGoogle({ email: owner.email, name: 'Max Muster', sub: OTHER_SUB });
		const res = await returnFromGoogle(
			current,
			await startLink(current, await signInAs(current, user.id)),
		);
		const ownGoogle = and(eq(accounts.userId, user.id), eq(accounts.providerId, 'google'));

		expect(redirectOf(res)).toStrictEqual({
			location: `${SECURITY_PAGE}?fehler=sso&error=account_already_linked_to_different_user`,
			session: false,
			status: 302,
		});
		await expect(
			current.get<Db>(DB).select({ id: accounts.id }).from(accounts).where(ownGoogle),
		).resolves.toStrictEqual([]);
	});
});

describe('logging of sso callbacks', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
		vi.restoreAllMocks();
	});

	it('logs the code of a failed callback, never who or what came with it', async () => {
		const current = await createTestApp({ config: { sso: BOTH } });
		app = current;
		const invited = await createUser(current);
		stubGoogle({ email: invited.email, name: 'Erika Beispiel', sub: GOOGLE_SUB });
		const flow = await startSignIn(current);
		const logs = captureLogs();
		const res = await returnFromGoogle(current, flow);
		const text = logs();

		expect(res.headers.location).toContain('error=account_not_linked');
		expect(text).toContain('SSO callback of google failed: account_not_linked');
		expect({
			code: text.includes(CODE),
			email: text.includes(invited.email),
			state: text.includes(flow.state),
			sub: text.includes(GOOGLE_SUB),
			token: text.includes(ACCESS_TOKEN),
		}).toStrictEqual({ code: false, email: false, state: false, sub: false, token: false });
	});

	it('logs no free text that a provider sends back', async () => {
		const current = await createTestApp({ config: { sso: BOTH } });
		app = current;
		const flow = await startSignIn(current);
		const freeText = 'Fehler bei paula.probe@example.org';
		const logs = captureLogs();
		const res = await request(current.getHttpServer())
			.get(GOOGLE_CALLBACK)
			.query({ error: freeText, state: flow.state })
			.set('Cookie', flow.cookie);
		const text = logs();

		expect(res.status).toBe(302);
		expect(text).toContain('SSO callback of google failed: an unreadable code');
		expect(text).not.toContain('paula.probe');
	});

	it('logs nothing for a successful sign-in', async () => {
		const current = await createTestApp({ config: { sso: BOTH } });
		app = current;
		const user = await createUser(current);
		await linkGoogle(current, user.id, GOOGLE_SUB);
		stubGoogle({ email: user.email, name: 'Erika Beispiel', sub: GOOGLE_SUB });
		const flow = await startSignIn(current);
		const logs = captureLogs();
		const res = await returnFromGoogle(current, flow);

		expect(redirectOf(res)).toMatchObject({ location: '/', session: true });
		expect(logs()).toBe('');
	});
});
