import { type SignInMethods, type SsoProvider, isSetupComplete } from '@wegweiser/shared';
import type { BetterAuthOptions } from 'better-auth';
import {
	APIError,
	createAuthMiddleware,
	formCsrfMiddleware,
	freshSessionMiddleware,
	getSessionFromCtx,
	isAPIError,
} from 'better-auth/api';
import { z } from 'zod';

import type { Db } from '#/db/client';
import {
	CREDENTIAL_PROVIDER,
	deletePassword,
	findAccountProvider,
	findUserIdByEmail,
	isOwnPasskey,
	loadPrincipalData,
} from '#/db/sign-in-methods';

// Better Auth enforces neither the mandatory second factor, nor that a person keeps a way to sign
// in, nor a fresh session for linking an SSO account. These rules add them on its hook API.

const SIGN_IN_EMAIL = '/sign-in/email';
// `/two-factor/verify-totp` takes `trustDevice`; so would `-otp` and `-backup-code`, which `auth.ts`
// disables.
const VERIFY_SECOND_FACTOR = '/two-factor/verify-';
// Better Auth's cookie of a trusted device (`TRUST_DEVICE_COOKIE_NAME`, not exported).
const TRUST_DEVICE_COOKIE = 'trust_device';
const DISABLE_TOTP = '/two-factor/disable';
const DELETE_PASSKEY = '/passkey/delete-passkey';
const UNLINK_ACCOUNT = '/unlink-account';
const LINK_SOCIAL = '/link-social';

/** The routes that remove a sign-in method. */
const REMOVALS = new Set([DISABLE_TOTP, DELETE_PASSKEY, UNLINK_ACCOUNT]);

// Better Auth's answer to a wrong password (`BASE_ERROR_CODES.INVALID_EMAIL_OR_PASSWORD`, which
// `better-auth` does not export). `second-factor.test.ts` compares both answers byte for byte.
const INVALID_EMAIL_OR_PASSWORD = {
	code: 'INVALID_EMAIL_OR_PASSWORD',
	message: 'Invalid email or password',
};
const LAST_SIGN_IN_METHOD = {
	code: 'LAST_SIGN_IN_METHOD',
	message: 'The last sign-in method cannot be removed',
};
const TRUST_DEVICE_DISABLED = {
	code: 'TRUST_DEVICE_DISABLED',
	message: 'Trusted devices are not supported',
};
// Better Auth's answer to a request without a valid session.
const UNAUTHORIZED = { code: 'UNAUTHORIZED', message: 'Unauthorized' };

// The hooks see the raw body: Better Auth validates it only inside the route, after them.
const signInBodySchema = z.object({ email: z.string(), password: z.string() });
const passkeyBodySchema = z.object({ id: z.string() });
const unlinkBodySchema = z.object({ accountId: z.string() });
const trustDeviceBodySchema = z.object({ trustDevice: z.literal(true) });

/** What the sign-in rule needs of Better Auth's password functions (`ctx.context.password`). */
interface PasswordHasher {
	readonly hash: (password: string) => Promise<string>;
	readonly config: { readonly maxPasswordLength: number };
}

/**
 * Refuses a password sign-in unless the person has a verified authenticator app, with the answer
 * Better Auth gives to a wrong password. A password counts only together with the app, so the
 * answer must not tell an attacker that the password was right. A deactivated person gets the same
 * answer, so it does not tell either that the person exists but is deactivated.
 *
 * @param db - The database.
 * @param body - The raw request body.
 * @param password - Better Auth's password functions.
 * @throws {APIError} 401 `INVALID_EMAIL_OR_PASSWORD`, after hashing the given password once, as
 *   Better Auth does for an unknown address: the response time does not tell the cases apart.
 */
async function refusePasswordWithoutApp(
	db: Db,
	body: unknown,
	password: PasswordHasher,
): Promise<void> {
	const parsed = signInBodySchema.safeParse(body);
	// Better Auth answers a malformed body and a too long password itself, without hashing.
	if (!parsed.success || parsed.data.password.length > password.config.maxPasswordLength) return;
	const userId = await findUserIdByEmail(db, parsed.data.email);
	// An unknown address: Better Auth hashes once and answers like a wrong password.
	if (userId === null) return;
	const data = await loadPrincipalData(db, userId);
	if (data !== null && !data.deactivated && data.methods.totp) return;
	await password.hash(parsed.data.password);
	throw APIError.from('UNAUTHORIZED', INVALID_EMAIL_OR_PASSWORD);
}

/** A request that removes a sign-in method. */
interface Removal {
	/** The signed-in person. */
	readonly userId: string;
	/** The removal route. */
	readonly path: string;
	/** Its raw request body. */
	readonly body: unknown;
}

/** A person's sign-in methods, read only. */
type Methods = Readonly<Omit<SignInMethods, 'sso'>> & { readonly sso: readonly SsoProvider[] };

/**
 * @param db - The database.
 * @param removal - A `/unlink-account` request, whose body names the account by its row id.
 * @param methods - The person's methods now.
 * @returns The methods left.
 */
async function afterUnlink(db: Db, removal: Removal, methods: Methods): Promise<Methods> {
	const parsed = unlinkBodySchema.safeParse(removal.body);
	if (!parsed.success) return methods;
	const provider = await findAccountProvider(db, removal.userId, parsed.data.accountId);
	if (provider === CREDENTIAL_PROVIDER) return { ...methods, password: false };
	return { ...methods, sso: methods.sso.filter((sso) => sso !== provider) };
}

/**
 * The sign-in methods a person keeps after a removal.
 *
 * @param db - The database.
 * @param removal - The removal.
 * @param methods - The person's methods now.
 * @returns The methods left. A body that names nothing of the person's removes nothing: the route
 *   then answers the error itself.
 */
async function remainingMethods(db: Db, removal: Removal, methods: Methods): Promise<Methods> {
	if (removal.path === DISABLE_TOTP) {
		// The after hook removes the password with the app.
		return { ...methods, password: false, totp: false };
	}
	if (removal.path !== DELETE_PASSKEY) return afterUnlink(db, removal, methods);
	const parsed = passkeyBodySchema.safeParse(removal.body);
	const own = parsed.success && (await isOwnPasskey(db, removal.userId, parsed.data.id));
	return own ? { ...methods, passkeys: methods.passkeys - 1 } : methods;
}

/**
 * Refuses the removal of a person's last way to sign in. A person whose setup is still open has
 * none yet, so nothing is refused then.
 *
 * @param db - The database.
 * @param userId - The signed-in person; without a session, the route answers 401 itself.
 * @param request - The removal route and its raw body.
 * @throws {APIError} 400 `LAST_SIGN_IN_METHOD` when the setup would no longer be complete.
 */
async function refuseLastMethodRemoval(
	db: Db,
	userId: string | undefined,
	request: Omit<Removal, 'userId'>,
): Promise<void> {
	if (userId === undefined) return;
	const data = await loadPrincipalData(db, userId);
	if (data === null || !isSetupComplete(data.methods)) return;
	const remaining = await remainingMethods(db, { ...request, userId }, data.methods);
	if (!isSetupComplete(remaining)) throw APIError.from('BAD_REQUEST', LAST_SIGN_IN_METHOD);
}

/**
 * Refuses to remember a device. Better Auth would set a cookie that skips the code at every sign-in
 * for 30 days, and the second factor is mandatory at every sign-in (design §6).
 *
 * @param body - The raw body of a `/two-factor/verify-*` request.
 * @throws {APIError} 400 `TRUST_DEVICE_DISABLED` for `trustDevice: true`.
 */
function refuseTrustedDevice(body: unknown): void {
	if (trustDeviceBodySchema.safeParse(body).success) {
		throw APIError.from('BAD_REQUEST', TRUST_DEVICE_DISABLED);
	}
}

/** A before hook's answer that sets headers on the request, before the route and its hooks. */
interface RequestHeadersChange {
	readonly context: { readonly headers: Headers };
}

/**
 * Drops the cookie of a trusted device from a sign-in. No device gets one any more
 * (`refuseTrustedDevice`), but one from earlier would still skip the code until it expires.
 *
 * @param cookie - The request's `Cookie` header.
 * @param trustDeviceCookie - The cookie's full name, with the app's prefix.
 * @returns For a request with that cookie, the change to a `Cookie` header without it; otherwise
 *   `null`, which changes nothing.
 */
function withoutTrustedDevice(
	cookie: string | null,
	trustDeviceCookie: string,
): RequestHeadersChange | null {
	if (cookie === null) return null;
	const pairs = cookie.split(';').map((pair) => pair.trim());
	const kept = pairs.filter((pair) => pair.split('=', 1)[0] !== trustDeviceCookie);
	if (kept.length === pairs.length) return null;
	return { context: { headers: new Headers({ cookie: kept.join('; ') }) } };
}

/**
 * The second-factor rules, as options for `betterAuth`. `buildAuthOptions` merges them in.
 *
 * - Before `/sign-in/email`: a password signs in only with a verified authenticator app, and always
 *   with its code: the cookie of a trusted device is dropped from the request.
 * - Before `/two-factor/verify-*`: no device is remembered (`trustDevice`).
 * - Before `/passkey/delete-passkey`, `/two-factor/disable` and `/unlink-account`: the last way to
 *   sign in cannot be removed.
 * - Before `/link-social`: a Google or Microsoft account is linked only from a session of the last
 *   day, as a new passkey or a first password (`AccountController`). An old, possibly stolen session
 *   must not add a lasting way in. Better Auth's own rule (`freshSessionMiddleware`, `freshAge`),
 *   which answers 403 `SESSION_NOT_FRESH`.
 * - After a successful `/two-factor/disable`: the password goes too. It counts only together with
 *   the app, so no password stays behind that can no longer sign in.
 * - Before every new session: none for a deactivated person, whatever the route.
 *
 * @param db - The database.
 * @returns The options `hooks` and `databaseHooks`.
 */
export function createSignInRules(
	db: Db,
): Required<Pick<BetterAuthOptions, 'databaseHooks' | 'hooks'>> {
	return {
		databaseHooks: {
			session: {
				create: {
					// Thrown, not `false`: with `false`, Better Auth 1.7.30 answers 500 to the code of the
					// authenticator app and to a passkey, and a wrong-password-like 401 only to a password.
					// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Better Auth's own argument type
					before: async (session) => {
						const data = await loadPrincipalData(db, session.userId);
						if (data === null || data.deactivated) {
							throw APIError.from('UNAUTHORIZED', UNAUTHORIZED);
						}
					},
				},
			},
		},
		hooks: {
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Better Auth's own argument type
			after: createAuthMiddleware(async (ctx) => {
				if (ctx.path !== DISABLE_TOTP || isAPIError(ctx.context.returned)) return;
				// The route's session middleware left the session here. Its cookie no longer works:
				// Better Auth replaced the session while turning the app off.
				const userId = ctx.context.session?.user.id;
				if (userId !== undefined) await deletePassword(db, userId);
			}),
			// Typed: Better Auth ignores an answer of another shape without a word.
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- as above
			before: createAuthMiddleware(async (ctx): Promise<RequestHeadersChange | null> => {
				if (ctx.path === SIGN_IN_EMAIL) {
					// The route checks the origin of a request without cookies only after these hooks.
					// Checked first here, a request from another site gets the route's 403 for every
					// address, not a 401 that tells which persons have no app yet.
					await formCsrfMiddleware(ctx);
					await refusePasswordWithoutApp(db, ctx.body, ctx.context.password);
					return withoutTrustedDevice(
						ctx.headers?.get('cookie') ?? null,
						ctx.context.createAuthCookie(TRUST_DEVICE_COOKIE).name,
					);
				}
				if (ctx.path.startsWith(VERIFY_SECOND_FACTOR)) refuseTrustedDevice(ctx.body);
				if (ctx.path === LINK_SOCIAL) await freshSessionMiddleware(ctx);
				if (REMOVALS.has(ctx.path)) {
					// A request with cookies passed Better Auth's origin check before the hooks.
					const session = await getSessionFromCtx(ctx);
					await refuseLastMethodRemoval(db, session?.user.id, { body: ctx.body, path: ctx.path });
				}
				return null;
			}),
		},
	};
}
