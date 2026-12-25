import { randomBytes, randomUUID } from 'node:crypto';

import type { Role } from '@wegweiser/shared';
import type { TestHelpers } from 'better-auth/plugins';
import { eq } from 'drizzle-orm';
import request from 'supertest';

import { AUTH, type Auth } from '#/auth/auth';
import { DB, type Db } from '#/db/client';
import { accounts, passkeys, sessions, userRoles, users } from '#/db/schema';
import { TEST_CONFIG, type TestApp } from '#test/test-app';
import { totpCode, totpSecretOf } from '#test/totp';

// An invented example password, long enough for `minPasswordLength`.
const TEST_PASSWORD = 'Beispiel-Passwort-2027';
// Random stand-ins of realistic size: a credential id and a COSE key.
const CREDENTIAL_ID_BYTES = 32;
const PUBLIC_KEY_BYTES = 77;
// The host part of `clientAddress`, below the broadcast address.
const CLIENT_ADDRESSES = 250;

let userCount = 0;
let addressCount = 0;

/**
 * Better Auth's `testUtils` helpers, which `createTestApp` turns on.
 *
 * @param app - The app under test.
 * @returns The helpers.
 * @throws {Error} When the app was built without `AUTH_TEST_UTILS`.
 */
async function testHelpers(app: TestApp): Promise<TestHelpers> {
	const context: object = await app.get<Auth>(AUTH).$context;
	if (!('test' in context)) throw new Error('Better Auth runs without testUtils');
	// `testUtils` is added only for tests, so the inferred context type does not carry `test`.
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- checked by `in` above
	return context.test as TestHelpers;
}

/**
 * Adds a password, as Better Auth stores it: in the `credential` account whose `accountId` is the
 * user's id.
 *
 * @param app - The app under test.
 * @param userId - The person.
 */
async function addPassword(app: TestApp, userId: string): Promise<void> {
	const { password } = await app.get<Auth>(AUTH).$context;
	await app
		.get<Db>(DB)
		.insert(accounts)
		.values({
			accountId: userId,
			password: await password.hash(TEST_PASSWORD),
			providerId: 'credential',
			userId,
		});
}

/**
 * Adds an authenticator app the way a person does: in a session, Better Auth adds it with the
 * password, then a first code verifies it. The session ends afterwards, so the person has none.
 * Through `auth.api`, which no rate limit counts.
 *
 * @param app - The app under test.
 * @param userId - The person, who already has a password.
 * @returns The app's secret in Base32.
 */
async function addTotp(app: TestApp, userId: string): Promise<string> {
	const auth = app.get<Auth>(AUTH);
	const helpers = await testHelpers(app);
	const { headers } = await helpers.login({ userId });
	const enabled = await auth.api.enableTwoFactor({ body: { password: TEST_PASSWORD }, headers });
	if (!('totpURI' in enabled)) throw new TypeError('Better Auth answered no TOTP URI');
	const secret = totpSecretOf(enabled.totpURI);
	await auth.api.verifyTOTP({ body: { code: totpCode(secret) }, headers });
	await app.get<Db>(DB).delete(sessions).where(eq(sessions.userId, userId));
	return secret;
}

/**
 * Adds a passkey row. Its key is random, so it only counts as a sign-in method; it cannot sign in.
 *
 * @param app - The app under test.
 * @param userId - The person.
 */
async function addPasskey(app: TestApp, userId: string): Promise<void> {
	await app
		.get<Db>(DB)
		.insert(passkeys)
		.values({
			backedUp: false,
			counter: 0,
			credentialID: randomBytes(CREDENTIAL_ID_BYTES).toString('base64url'),
			deviceType: 'singleDevice',
			name: 'Beispiel-Passkey',
			publicKey: randomBytes(PUBLIC_KEY_BYTES).toString('base64'),
			transports: 'internal',
			userId,
		});
}

/**
 * Adds a linked Google account.
 *
 * @param app - The app under test.
 * @param userId - The person.
 */
async function addGoogle(app: TestApp, userId: string): Promise<void> {
	await app
		.get<Db>(DB)
		.insert(accounts)
		.values({ accountId: randomUUID(), providerId: 'google', userId });
}

/**
 * Inserts an active person with roles.
 *
 * @param db - The database.
 * @param person - The person.
 * @param person.email - The e-mail address.
 * @param person.name - The name.
 * @param person.roles - The roles.
 * @returns The person's id.
 */
async function insertUser(
	db: Db,
	person: { readonly email: string; readonly name: string; readonly roles: readonly Role[] },
): Promise<string> {
	const [{ id }] = await db
		.insert(users)
		.values({ email: person.email, emailVerified: true, name: person.name })
		.returning({ id: users.id });
	if (person.roles.length > 0) {
		await db.insert(userRoles).values(person.roles.map((role) => ({ role, userId: id })));
	}
	return id;
}

// What `createUser` adds per sign-in method, besides the authenticator app (`addTotp`), which
// needs the password first.
const ADD_METHOD = {
	google: addGoogle,
	passkey: addPasskey,
	password: addPassword,
} as const;

/**
 * Adds sign-in methods to a person, the authenticator app last.
 *
 * @param app - The app under test.
 * @param userId - The person.
 * @param methods - The methods.
 * @returns The app's secret in Base32, with the method `totp`.
 * @throws {Error} For the method `totp` without `password`: Better Auth adds an app only with it.
 */
async function addMethods(
	app: TestApp,
	userId: string,
	methods: readonly (keyof typeof ADD_METHOD | 'totp')[],
): Promise<string | undefined> {
	if (methods.includes('totp') && !methods.includes('password')) {
		throw new Error('The method totp needs the method password');
	}
	await Promise.all(
		methods.map(async (method) => {
			if (method !== 'totp') await ADD_METHOD[method](app, userId);
		}),
	);
	return methods.includes('totp') ? addTotp(app, userId) : undefined;
}

/** A sign-in method that `createUser` sets up. `totp` needs `password` as well. */
export type TestSignInMethod = keyof typeof ADD_METHOD | 'totp';

export interface CreateUserOptions {
	readonly name?: string;
	/** Default: a new `erika.beispiel.<n>@example.org`, so that one app can hold several people. */
	readonly email?: string;
	/** Default: Beirat. */
	readonly roles?: readonly Role[];
	/** Default: none, so the setup is open. */
	readonly methods?: readonly TestSignInMethod[];
	readonly deactivated?: boolean;
}

export interface CreatedUser {
	readonly id: string;
	readonly email: string;
	/** Set with the method `password`. */
	readonly password?: string;
	/** Set with the method `totp`: the authenticator app's secret in Base32, for `totpCode`. */
	readonly totpSecret?: string;
}

/**
 * Creates a person directly in the database, past Better Auth (which refuses every new user) and
 * past the invitation. The authenticator app goes through Better Auth's own flow.
 *
 * @param app - The app under test.
 * @param options - The person and their sign-in methods.
 * @returns The person's id and e-mail address, and the password and the app's secret if set.
 * @throws {Error} For the method `totp` without `password`: Better Auth adds an app only with it.
 */
export async function createUser(
	app: TestApp,
	options: CreateUserOptions = {},
): Promise<CreatedUser> {
	userCount += 1;
	const db = app.get<Db>(DB);
	const email = (options.email ?? `erika.beispiel.${String(userCount)}@example.org`).toLowerCase();
	const methods = [...new Set(options.methods)];
	const id = await insertUser(db, {
		email,
		name: options.name ?? 'Erika Beispiel',
		roles: options.roles ?? ['board'],
	});
	const totpSecret = await addMethods(app, id, methods);
	// Last: Better Auth gives a deactivated person no session, and `addTotp` needs one.
	if (options.deactivated === true) {
		await db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, id));
	}
	return {
		email,
		id,
		...(methods.includes('password') ? { password: TEST_PASSWORD } : {}),
		...(totpSecret === undefined ? {} : { totpSecret }),
	};
}

/**
 * Signs a person in without a sign-in method, through `testUtils`.
 *
 * @param app - The app under test.
 * @param userId - The person.
 * @returns The `Cookie` header of the new session.
 */
export async function signInAs(app: TestApp, userId: string): Promise<string> {
	const helpers = await testHelpers(app);
	const { headers } = await helpers.login({ userId });
	const cookie = headers.get('cookie');
	if (cookie === null) throw new Error('testUtils returned no cookie');
	return cookie;
}

/**
 * Starts a POST below `/api/auth`. Better Auth checks the `Origin` of every POST.
 *
 * @param app - The app under test.
 * @param path - The full path, for example `/api/auth/sign-in/email`.
 * @returns The supertest request, to add a body and headers to.
 */
export function authPost(app: TestApp, path: string): request.Test {
	return request(app.getHttpServer()).post(path).set('Origin', TEST_CONFIG.appOrigin);
}

/**
 * A client address of its own for a request, as `X-Forwarded-For`. Better Auth's rate limits count
 * per address and path (three per 10 seconds on sign-in and the two-factor routes, five per minute on
 * accepting an invitation), so the tests that do not test them send each request from a new one.
 *
 * @returns An address from the documentation range `198.51.100.0/24`.
 */
export function clientAddress(): string {
	addressCount += 1;
	return `198.51.100.${String(addressCount % CLIENT_ADDRESSES)}`;
}

/** The methods that change data. The origin guard checks them on every Nest route. */
export type WriteMethod = 'delete' | 'patch' | 'post' | 'put';

/**
 * Starts a write to a Nest route as the web app sends it: from the app's own origin. Every test that
 * writes through a Nest route uses it; the routes below `/api/auth` use `authPost`.
 *
 * @param app - The app under test.
 * @param method - The HTTP method.
 * @param path - The full path, for example `/api/users`.
 * @returns The supertest request, to add a body, a cookie and other headers to.
 */
export function writeRequest(app: TestApp, method: WriteMethod, path: string): request.Test {
	return request(app.getHttpServer())[method](path).set('Origin', TEST_CONFIG.appOrigin);
}

/**
 * The status and body of a response, to check both in one assertion.
 *
 * @param res - The response.
 * @param res.status - Its status.
 * @param res.body - Its parsed body.
 * @returns Both.
 */
export function answerOf({ body, status }: { readonly body: unknown; readonly status: number }): {
	body: unknown;
	status: number;
} {
	return { body, status };
}

/**
 * The `Set-Cookie` headers of a response as one string.
 *
 * @param res - The response.
 * @param res.headers - Its headers.
 * @returns All cookies, one per line, or an empty string.
 */
export function setCookies({ headers }: { readonly headers: unknown }): string {
	const header: unknown =
		typeof headers === 'object' && headers !== null && 'set-cookie' in headers
			? headers['set-cookie']
			: undefined;
	return Array.isArray(header) ? header.join('\n') : '';
}

/**
 * What a client sees of a response, byte for byte: to check that two answers do not differ.
 *
 * @param res - The response.
 * @param res.headers - Its headers.
 * @param res.status - Its status.
 * @param res.text - Its raw body.
 * @returns Its status, raw body and the cookies it sets.
 */
export function rawAnswerOf(res: {
	readonly headers: unknown;
	readonly status: number;
	readonly text: string;
}): { cookies: string; status: number; text: string } {
	return { cookies: setCookies(res), status: res.status, text: res.text };
}

/**
 * The cookies a response sets, as the `Cookie` header a browser sends with its next request.
 *
 * @param res - The response.
 * @param res.headers - Its headers.
 * @returns Each cookie as `name=value`, separated by `; `, without the cookies the response clears.
 */
export function cookieHeader(res: { readonly headers: unknown }): string {
	return setCookies(res)
		.split('\n')
		.map((line) => line.split(';', 1)[0])
		.filter((pair) => pair.includes('=') && !pair.endsWith('='))
		.join('; ');
}

/**
 * The ids of a person's sessions.
 *
 * @param app - The app under test.
 * @param userId - The person.
 * @returns The ids of the `sessions` rows.
 */
export async function listSessionIds(app: TestApp, userId: string): Promise<string[]> {
	const rows = await app
		.get<Db>(DB)
		.select({ id: sessions.id })
		.from(sessions)
		.where(eq(sessions.userId, userId));
	return rows.map((row) => row.id);
}

/** A write to the api: the method and the full path. */
export type Route = readonly [WriteMethod, string];

/** A signed-in person: their id and the `Cookie` header of their session. */
export interface SignedIn {
	readonly id: string;
	readonly cookie: string;
}

/**
 * Creates a person and signs them in.
 *
 * @param app - The app under test.
 * @param options - The person; default: Max Muster, an Admin with a passkey.
 * @returns The person's id and session.
 */
export async function signedIn(app: TestApp, options: CreateUserOptions = {}): Promise<SignedIn> {
	const user = await createUser(app, {
		methods: ['passkey'],
		name: 'Max Muster',
		roles: ['admin'],
		...options,
	});
	return { cookie: await signInAs(app, user.id), id: user.id };
}

/**
 * A write to the api from the app's own origin.
 *
 * @param app - The app under test.
 * @param cookie - The session.
 * @param route - The method and the path.
 * @returns The supertest request, to add a body to.
 */
export function write(app: TestApp, cookie: string, route: Route): request.Test {
	const [method, path] = route;
	return writeRequest(app, method, path).set('Cookie', cookie);
}
