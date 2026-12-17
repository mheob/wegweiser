import { randomBytes, randomUUID } from 'node:crypto';

import type { Role } from '@wegweiser/shared';
import { symmetricEncrypt } from 'better-auth/crypto';
import type { TestHelpers } from 'better-auth/plugins';
import { eq } from 'drizzle-orm';
import request from 'supertest';

import { AUTH, type Auth } from '#/auth/auth';
import { DB, type Db } from '#/db/client';
import { accounts, passkeys, sessions, twoFactors, userRoles, users } from '#/db/schema';
import { TEST_CONFIG, type TestApp } from '#test/test-app';

// An invented example password, long enough for `minPasswordLength`.
const TEST_PASSWORD = 'Beispiel-Passwort-2027';
// Random stand-ins of realistic size: an authenticator app's secret, a credential id and a COSE key.
const TOTP_SECRET_BYTES = 20;
const CREDENTIAL_ID_BYTES = 32;
const PUBLIC_KEY_BYTES = 77;

let userCount = 0;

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
 * Adds a verified authenticator app whose secret no test knows.
 *
 * @param app - The app under test.
 * @param userId - The person.
 */
async function addTotp(app: TestApp, userId: string): Promise<void> {
	const db = app.get<Db>(DB);
	const { secretConfig: key } = await app.get<Auth>(AUTH).$context;
	const secret = randomBytes(TOTP_SECRET_BYTES).toString('hex');
	await db.insert(twoFactors).values({
		backupCodes: await symmetricEncrypt({ data: '[]', key }),
		secret: await symmetricEncrypt({ data: secret, key }),
		userId,
		verified: true,
	});
	await db.update(users).set({ twoFactorEnabled: true }).where(eq(users.id, userId));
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

// What `createUser` adds per sign-in method.
const ADD_METHOD = {
	google: addGoogle,
	passkey: addPasskey,
	password: addPassword,
	totp: addTotp,
} as const;

/** A sign-in method that `createUser` sets up. */
export type TestSignInMethod = keyof typeof ADD_METHOD;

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
}

/**
 * Creates a person directly in the database, past Better Auth (which refuses every new user) and
 * past the invitation.
 *
 * @param app - The app under test.
 * @param options - The person and their sign-in methods.
 * @returns The person's id and e-mail address, and the password if one was set.
 */
export async function createUser(
	app: TestApp,
	options: CreateUserOptions = {},
): Promise<CreatedUser> {
	userCount += 1;
	const db = app.get<Db>(DB);
	const email = (options.email ?? `erika.beispiel.${String(userCount)}@example.org`).toLowerCase();
	const [{ id }] = await db
		.insert(users)
		.values({
			deactivatedAt: options.deactivated === true ? new Date() : null,
			email,
			emailVerified: true,
			name: options.name ?? 'Erika Beispiel',
		})
		.returning({ id: users.id });
	const roles = options.roles ?? ['board'];
	if (roles.length > 0) {
		await db.insert(userRoles).values(roles.map((role) => ({ role, userId: id })));
	}
	const methods = new Set(options.methods);
	await Promise.all([...methods].map(async (method) => ADD_METHOD[method](app, id)));
	return { email, id, ...(methods.has('password') ? { password: TEST_PASSWORD } : {}) };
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
