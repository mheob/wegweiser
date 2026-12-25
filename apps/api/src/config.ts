import { z } from 'zod';

import { BUILD_VERSION } from '#/version';

const DEFAULT_PORT = 3000;
const MAX_PORT = 65_535;
// Better Auth needs at least 32 characters; `openssl rand -base64 32` gives 44.
const MIN_AUTH_SECRET_LENGTH = 32;

const databaseUrlSchema = z.url({ protocol: /^postgres(?:ql)?$/u });

// Only the migrations read it. They run as the owner of the tables, the app never does.
const databaseEnvSchema = z.object({ DATABASE_URL: databaseUrlSchema });

/**
 * Whether the value is an origin the app may run on: `https://` with any host, or `http://localhost`
 * with a port for local development. Never a path, a query or a trailing slash, because Better Auth
 * and WebAuthn compare it with the browser's origin as it is.
 *
 * @param value - The value of `APP_ORIGIN`.
 * @returns Whether it is such an origin.
 */
function isAppOrigin(value: string): boolean {
	if (!URL.canParse(value)) return false;
	const url = new URL(value);
	if (url.origin !== value) return false;
	return url.protocol === 'https:' || (url.hostname === 'localhost' && url.port !== '');
}

const optionalValue = z.string().min(1).optional();

// Each SSO provider needs both of its variables or none.
const SSO_ENV_PAIRS = [
	['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
	['MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET'],
] as const;

const envSchema = z
	.object({
		APP_DATABASE_URL: databaseUrlSchema,
		APP_ORIGIN: z.string().refine(isAppOrigin),
		AUTH_SECRET: z.string().min(MIN_AUTH_SECRET_LENGTH),
		GOOGLE_CLIENT_ID: optionalValue,
		GOOGLE_CLIENT_SECRET: optionalValue,
		MICROSOFT_CLIENT_ID: optionalValue,
		MICROSOFT_CLIENT_SECRET: optionalValue,
		PORT: z.coerce.number().int().min(1).max(MAX_PORT).default(DEFAULT_PORT),
		WEB_DIST_DIR: z.string().min(1).optional(),
		WEG_ADDRESS: z.string().min(1),
		WEG_CONTACT_EMAIL: z.email(),
	})
	.superRefine(
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Zod's context collects the issues
		(env, context) => {
			for (const pair of SSO_ENV_PAIRS) {
				const [first, second] = pair;
				if ((env[first] === undefined) !== (env[second] === undefined)) {
					for (const name of pair)
						context.addIssue({ code: 'custom', message: 'both or none', path: [name] });
				}
			}
		},
		// Also when another variable failed, so that one error names every problem.
		{ when: () => true },
	);

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- only reads the Zod error
function invalidNames(error: z.ZodError): string {
	return Object.keys(z.flattenError(error).fieldErrors).join(', ');
}

/**
 * The entry of one provider for `AppConfig.sso`.
 *
 * @param provider - The provider's key.
 * @param clientId - Its client id, if set.
 * @param clientSecret - Its client secret, if set. The schema has checked that both or none are set.
 * @returns `{ [provider]: client }`, or an empty object when the provider is not configured.
 */
function ssoClient(
	provider: keyof SsoConfig,
	clientId: string | undefined,
	clientSecret: string | undefined,
): SsoConfig {
	if (clientId === undefined || clientSecret === undefined) return {};
	return { [provider]: { clientId, clientSecret } };
}

/** The identity of the WEG. Not secret: it appears in the app's footer. */
export interface WegIdentityConfig {
	readonly address: string;
	readonly contactEmail: string;
}

/** The OAuth client of one SSO provider. Secret: never logged. */
export interface SsoClientConfig {
	readonly clientId: string;
	readonly clientSecret: string;
}

/** The SSO providers that are configured; a missing one is off. */
export interface SsoConfig {
	readonly google?: SsoClientConfig;
	readonly microsoft?: SsoClientConfig;
}

export interface AppConfig {
	/** The connection of the role `wegweiser_app`, which cannot change the history. */
	readonly databaseUrl: string;
	readonly identity: WegIdentityConfig;
	readonly appVersion: string;
	/** The origin the browser sees, for example `https://beirat.weg-ths.de`. */
	readonly appOrigin: string;
	/** Signs and encrypts Better Auth's cookies and secrets. Secret: never logged. */
	readonly authSecret: string;
	readonly port: number;
	readonly sso: SsoConfig;
	readonly webDistDir: string | undefined;
}

/** Injection token for the `AppConfig` that `readConfig` returns. */
export const APP_CONFIG = Symbol('APP_CONFIG');

/**
 * Reads only what the database migration needs, the owner's connection, so it does not depend on the
 * rest of the configuration (the deploy workflow sets only `DATABASE_URL`).
 *
 * @param env - The environment, usually `process.env`.
 * @returns The connection URL.
 * @throws {Error} When `DATABASE_URL` is missing or invalid. The message names the variable, never
 *   its value.
 */
export function readDatabaseConfig(env: Readonly<Record<string, string | undefined>>): {
	readonly databaseUrl: string;
} {
	const result = databaseEnvSchema.safeParse(env);
	if (!result.success) throw new Error(`Invalid configuration: ${invalidNames(result.error)}`);
	return { databaseUrl: result.data.DATABASE_URL };
}

/**
 * Reads the app's configuration. The app reads its environment nowhere else, so every variable is
 * checked here.
 *
 * @param env - The environment, usually `process.env`.
 * @param appVersion - The version fixed at build time (`src/version.ts`).
 * @returns The checked configuration.
 * @throws {Error} When a variable is missing or invalid. The message names the variables, never
 *   their values, because those may be secret.
 */
export function readConfig(
	env: Readonly<Record<string, string | undefined>>,
	appVersion: string = BUILD_VERSION,
): AppConfig {
	const result = envSchema.safeParse(env);
	if (!result.success) {
		throw new Error(`Invalid configuration: ${invalidNames(result.error)}`);
	}
	const { data } = result;
	return {
		appOrigin: data.APP_ORIGIN,
		appVersion,
		authSecret: data.AUTH_SECRET,
		databaseUrl: data.APP_DATABASE_URL,
		identity: {
			address: data.WEG_ADDRESS,
			contactEmail: data.WEG_CONTACT_EMAIL,
		},
		port: data.PORT,
		sso: {
			...ssoClient('google', data.GOOGLE_CLIENT_ID, data.GOOGLE_CLIENT_SECRET),
			...ssoClient('microsoft', data.MICROSOFT_CLIENT_ID, data.MICROSOFT_CLIENT_SECRET),
		},
		webDistDir: data.WEB_DIST_DIR,
	};
}
