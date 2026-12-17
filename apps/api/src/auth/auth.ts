import { passkey } from '@better-auth/passkey';
import { SECOND_FACTOR_LOCKOUT } from '@wegweiser/shared';
import { type BetterAuthOptions, type ValidateUserInfoResult, betterAuth } from 'better-auth';
import { testUtils as testUtilsPlugin, twoFactor } from 'better-auth/plugins';
import type { GoogleOptions, MicrosoftOptions } from 'better-auth/social-providers';

import { createAuthLogger } from '#/auth/auth-logger';
import { invitationPlugin } from '#/auth/invitation-plugin';
import { createSignInRules } from '#/auth/sign-in-rules';
import { ssoCallbackLog } from '#/auth/sso-callback-log';
import type { AppConfig, SsoConfig } from '#/config';
import { createAuthDatabase } from '#/db/auth-adapter';
import type { Db } from '#/db/client';
import { createInvitationsRepository } from '#/db/invitations-repository';

const DAY_SECONDS = 86_400;
const MINUTE_SECONDS = 60;
const SESSION_DAYS = 30;
const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 128;
const TOTP_DIGITS = 6;
const TOTP_PERIOD_SECONDS = 30;
// Guessing invitation links: five attempts per minute and client address.
const INVITATION_ATTEMPTS = 5;
const INVITATION_WINDOW_SECONDS = 60;
// Where Better Auth sends a failed return from Google or Microsoft whose flow named no page of its
// own, such as a callback without its state. The sign-in page shows its SSO text for `fehler=sso`.
const SSO_ERROR_URL = '/anmelden?fehler=sso';

/** The argument Better Auth passes to `user.validateUserInfo`. */
type UserInfoCheck = Parameters<
	NonNullable<NonNullable<BetterAuthOptions['user']>['validateUserInfo']>
>[0];

/**
 * Refuses every new user that Better Auth would create, by any method: people are created only by
 * our own code, from an invitation or as the first admin. Linking an account to an existing person
 * and their next SSO sign-in stay allowed.
 *
 * @param check - Better Auth's identity check.
 * @param check.source - What Better Auth is about to do, and by which method.
 * @returns A rejection for `create-user`, otherwise nothing.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Better Auth's own argument type
function validateUserInfo({ source }: UserInfoCheck): ValidateUserInfoResult | undefined {
	return source.action === 'create-user' ? { error: 'invitation_required' } : undefined;
}

/** The providers of `buildAuthOptions`. */
interface SsoProviderOptions {
	readonly google?: GoogleOptions;
	readonly microsoft?: MicrosoftOptions;
}

/**
 * The configured SSO providers, as Better Auth's `socialProviders`. Neither signs anyone up: people
 * are created only by invitation, so a sign-in finds a person only by a linked account. Neither sets
 * `overrideUserInfoOnSignIn`: a provider never changes a person's name or e-mail address.
 *
 * @param sso - The configured providers; a missing one is off.
 * @returns The options of the configured providers only.
 */
function ssoProviders(sso: SsoConfig): SsoProviderOptions {
	const common = {
		disableImplicitSignUp: true,
		disableSignUp: true,
		prompt: 'select_account',
	} as const;
	return {
		...(sso.google === undefined
			? {}
			: {
					google: {
						...common,
						clientId: sso.google.clientId,
						clientSecret: sso.google.clientSecret,
					},
				}),
		...(sso.microsoft === undefined
			? {}
			: {
					microsoft: {
						...common,
						clientId: sso.microsoft.clientId,
						clientSecret: sso.microsoft.clientSecret,
						// Only the identity: Better Auth reads the person from the id token. Without
						// `offline_access` Microsoft hands out no refresh token, and without `User.Read` the
						// access token cannot read Microsoft Graph.
						disableDefaultScope: true,
						// No photo from Microsoft Graph: the app never stores one, so the request would only
						// pass the access token on.
						disableProfilePhoto: true,
						scope: ['openid', 'profile', 'email'],
						// Work and personal accounts.
						tenantId: 'common',
					},
				}),
	};
}

/** What `buildAuthOptions` needs. */
export interface AuthDeps {
	readonly db: Db;
	readonly config: AppConfig;
	/** Adds Better Auth's `testUtils` (sessions without sign-in). Only the tests turn it on. */
	readonly testUtils?: boolean;
}

/** Injection token for the app's Better Auth instance (`Auth`). */
export const AUTH = Symbol('AUTH');

/** Injection token for `AuthDeps.testUtils`; `AuthModule` provides `false`, the tests `true`. */
export const AUTH_TEST_UTILS = Symbol('AUTH_TEST_UTILS');

/**
 * The options of the app's Better Auth instance. Separate from `createAuth`, so the tests can check
 * the security-relevant options directly.
 *
 * @param deps - The database, the configuration and whether to add `testUtils`.
 * @param deps.config - The app's configuration.
 * @param deps.db - The app's database.
 * @param deps.testUtils - Whether to add `testUtils`.
 * @returns The options for `betterAuth`. The type is inferred, so the plugins' endpoints stay typed.
 */
// oxlint-disable-next-line typescript/explicit-function-return-type, typescript/explicit-module-boundary-types -- see @returns
export function buildAuthOptions({ config, db, testUtils = false }: AuthDeps) {
	return {
		...createSignInRules(db),
		// SSO accounts are linked only from inside the person's own session (`/link-social`, which
		// needs a fresh session: `sign-in-rules.ts`), never by a matching e-mail address. So the
		// address may differ from the invited one. No provider is trusted: Microsoft does not verify
		// its e-mail claim. `updateUserInfoOnLink` stays off: linking never changes name or address.
		// The app never uses the provider tokens; Better Auth stores access and refresh tokens
		// encrypted with the auth secret (the id token stays plain: Better Auth never encrypts it).
		account: {
			accountLinking: {
				allowDifferentEmails: true,
				disableImplicitLinking: true,
				enabled: true,
				trustedProviders: [],
			},
			encryptOAuthTokens: true,
		},
		advanced: {
			// With an `https` origin Better Auth adds `__Secure-`: `__Secure-wg.session_token`.
			cookiePrefix: 'wg',
			database: { generateId: 'uuid' },
			defaultCookieAttributes: { httpOnly: true, sameSite: 'lax' },
			// Pinned: by default Better Auth skips its origin and CSRF checks whenever `NODE_ENV` is `test`
			// or `TEST` is set, so the tests would not cover them and a stray variable could turn them off.
			disableCSRFCheck: false,
			disableOriginCheck: false,
			useSecureCookies: config.appOrigin.startsWith('https://'),
		},
		appName: 'WEGweiser',
		basePath: '/api/auth',
		baseURL: config.appOrigin,
		database: createAuthDatabase(db),
		// No self-service: no sign-up, no reset or verification mail, and changes to the person go
		// through our own routes.
		disabledPaths: [
			'/sign-up/email',
			'/request-password-reset',
			'/change-email',
			'/delete-user',
			'/update-user',
			'/send-verification-email',
			// The provider tokens serve only the sign-in: no route hands them out (decrypted) or calls the
			// provider with them.
			'/get-access-token',
			'/refresh-token',
			'/account-info',
			// Unused: they hand out or accept a second factor that the security page never shows.
			'/two-factor/get-totp-uri',
			'/two-factor/generate-backup-codes',
			'/two-factor/verify-backup-code',
			'/two-factor/send-otp',
			'/two-factor/verify-otp',
		],
		// Without `sendResetPassword`: a lost access is reset by an admin.
		emailAndPassword: {
			disableSignUp: true,
			enabled: true,
			maxPasswordLength: MAX_PASSWORD_LENGTH,
			minPasswordLength: MIN_PASSWORD_LENGTH,
			revokeSessionsOnPasswordReset: true,
		},
		// Never the message of an error: it can carry a query and its parameters (`auth-logger.ts`).
		// Without warnings in tests: they sign in with wrong passwords on purpose.
		logger: createAuthLogger({ warnings: !testUtils }),
		// An unexpected error leaves the handler instead of reaching better-call's own `console.error`,
		// which prints it whole; `configureApp` logs it like `authLogger` and answers 500. A failed SSO
		// return without a page of its own goes to the sign-in page, never to Better Auth's error page.
		onAPIError: { errorURL: SSO_ERROR_URL, throw: true },
		plugins: [
			passkey({
				authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
				origin: config.appOrigin,
				rpID: new URL(config.appOrigin).hostname,
				rpName: 'WEGweiser',
			}),
			// `/two-factor/enable` still writes backup codes, but no route shows or accepts them (see
			// `disabledPaths`): an admin resets a lost access.
			twoFactor({
				// Better Auth's defaults, pinned: the sign-in page names the minutes.
				accountLockout: {
					durationSeconds: SECOND_FACTOR_LOCKOUT.minutes * MINUTE_SECONDS,
					enabled: true,
					maxFailedAttempts: SECOND_FACTOR_LOCKOUT.maxFailedAttempts,
				},
				issuer: 'WEGweiser',
				totpOptions: { digits: TOTP_DIGITS, period: TOTP_PERIOD_SECONDS },
			}),
			invitationPlugin(createInvitationsRepository(db)),
			ssoCallbackLog(),
			...(testUtils ? [testUtilsPlugin()] : []),
		],
		// In the database: memory does not reach across serverless instances.
		rateLimit: {
			customRules: {
				'/invitation/accept': { max: INVITATION_ATTEMPTS, window: INVITATION_WINDOW_SECONDS },
			},
			enabled: true,
			storage: 'database',
		},
		secret: config.authSecret,
		// 30 days, renewed daily. Changes to passkeys need a sign-in within 24 hours. No cookie
		// cache, so a revoked session ends at once.
		session: {
			expiresIn: SESSION_DAYS * DAY_SECONDS,
			freshAge: DAY_SECONDS,
			updateAge: DAY_SECONDS,
		},
		socialProviders: ssoProviders(config.sso),
		// Pinned, so that no environment variable can turn it on.
		telemetry: { enabled: false },
		trustedOrigins: [config.appOrigin],
		user: {
			additionalFields: {
				deactivatedAt: { input: false, required: false, type: 'date' },
			},
			validateUserInfo,
		},
	} satisfies BetterAuthOptions;
}

/**
 * Creates the app's Better Auth instance.
 *
 * @param deps - See `buildAuthOptions`.
 * @returns The instance; `toNodeHandler` mounts it, `auth.api` calls it from server code.
 */
// oxlint-disable-next-line typescript/explicit-function-return-type, typescript/explicit-module-boundary-types -- as `buildAuthOptions`
export function createAuth(deps: AuthDeps) {
	return betterAuth(buildAuthOptions(deps));
}

/** The app's Better Auth instance. */
export type Auth = ReturnType<typeof createAuth>;
