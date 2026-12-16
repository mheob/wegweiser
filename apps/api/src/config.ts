import { z } from 'zod';

import { BUILD_VERSION } from '#/version';

const DEFAULT_PORT = 3000;
const MAX_PORT = 65_535;

const databaseEnvSchema = z.object({
	DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/u }),
});

const envSchema = databaseEnvSchema.extend({
	PORT: z.coerce.number().int().min(1).max(MAX_PORT).default(DEFAULT_PORT),
	WEB_DIST_DIR: z.string().min(1).optional(),
	WEG_ADDRESS: z.string().min(1),
	WEG_CONTACT_EMAIL: z.email(),
	WEG_LOGO_ALT: z.string().min(1),
});

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- only reads the Zod error
function invalidNames(error: z.ZodError): string {
	return Object.keys(z.flattenError(error).fieldErrors).join(', ');
}

/** The identity of the WEG. Not secret: it appears in the app's footer. */
export interface WegIdentityConfig {
	readonly address: string;
	readonly contactEmail: string;
	readonly logoAlt: string;
}

export interface AppConfig {
	readonly databaseUrl: string;
	readonly identity: WegIdentityConfig;
	readonly appVersion: string;
	readonly port: number;
	readonly webDistDir: string | undefined;
}

/** Injection token for the `AppConfig` that `readConfig` returns. */
export const APP_CONFIG = Symbol('APP_CONFIG');

/**
 * Reads only what the database migration needs, so it does not depend on the rest of the
 * configuration (the deploy workflow sets only `DATABASE_URL`).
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
	return {
		appVersion,
		databaseUrl: result.data.DATABASE_URL,
		identity: {
			address: result.data.WEG_ADDRESS,
			contactEmail: result.data.WEG_CONTACT_EMAIL,
			logoAlt: result.data.WEG_LOGO_ALT,
		},
		port: result.data.PORT,
		webDistDir: result.data.WEB_DIST_DIR,
	};
}
