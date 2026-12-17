import { type SignInMethods, type SsoProvider, isSetupComplete } from '@wegweiser/shared';
import type { BetterAuthOptions } from 'better-auth';
import {
	APIError,
	createAuthMiddleware,
	formCsrfMiddleware,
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

// Better Auth enforces neither the mandatory second factor nor that a person keeps a way to sign
// in. These rules add both on its hook API.

const SIGN_IN_EMAIL = '/sign-in/email';
const DISABLE_TOTP = '/two-factor/disable';
const DELETE_PASSKEY = '/passkey/delete-passkey';
const UNLINK_ACCOUNT = '/unlink-account';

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
// Better Auth's answer to a request without a valid session.
const UNAUTHORIZED = { code: 'UNAUTHORIZED', message: 'Unauthorized' };

// The hooks see the raw body: Better Auth validates it only inside the route, after them.
const signInBodySchema = z.object({ email: z.string(), password: z.string() });
const passkeyBodySchema = z.object({ id: z.string() });
const unlinkBodySchema = z.object({ accountId: z.string() });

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
 * @param removal - The removal.
 * @throws {APIError} 400 `LAST_SIGN_IN_METHOD` when the setup would no longer be complete.
 */
async function refuseLastMethodRemoval(db: Db, removal: Removal): Promise<void> {
	const data = await loadPrincipalData(db, removal.userId);
	if (data === null || !isSetupComplete(data.methods)) return;
	const remaining = await remainingMethods(db, removal, data.methods);
	if (!isSetupComplete(remaining)) throw APIError.from('BAD_REQUEST', LAST_SIGN_IN_METHOD);
}

/**
 * The second-factor rules, as options for `betterAuth`. `buildAuthOptions` merges them in.
 *
 * - Before `/sign-in/email`: a password signs in only with a verified authenticator app.
 * - Before `/passkey/delete-passkey`, `/two-factor/disable` and `/unlink-account`: the last way to
 *   sign in cannot be removed.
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
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- as above
			before: createAuthMiddleware(async (ctx) => {
				if (ctx.path === SIGN_IN_EMAIL) {
					// The route checks the origin of a request without cookies only after these hooks.
					// Checked first here, a request from another site gets the route's 403 for every
					// address, not a 401 that tells which persons have no app yet.
					await formCsrfMiddleware(ctx);
					await refusePasswordWithoutApp(db, ctx.body, ctx.context.password);
					return;
				}
				if (!REMOVALS.has(ctx.path)) return;
				// A request with cookies passed Better Auth's origin check before the hooks.
				const session = await getSessionFromCtx(ctx);
				// Without a session, the route answers 401 itself.
				if (session === null) return;
				await refuseLastMethodRemoval(db, {
					body: ctx.body,
					path: ctx.path,
					userId: session.user.id,
				});
			}),
		},
	};
}
