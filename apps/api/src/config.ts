import { z } from 'zod';

import { BUILD_VERSION } from './version.js';

const DEFAULT_PORT = 3000;
const MAX_PORT = 65_535;

const envSchema = z.object({
	DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/u }),
	PORT: z.coerce.number().int().min(1).max(MAX_PORT).default(DEFAULT_PORT),
	WEB_DIST_DIR: z.string().min(1).optional(),
});

export interface AppConfig {
	readonly databaseUrl: string;
	readonly appVersion: string;
	readonly port: number;
	readonly webDistDir: string | undefined;
}

/** Injection token for the `AppConfig` that `readConfig` returns. */
export const APP_CONFIG = Symbol('APP_CONFIG');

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
		const names = Object.keys(z.flattenError(result.error).fieldErrors);
		throw new Error(`Invalid configuration: ${names.join(', ')}`);
	}
	return {
		appVersion,
		databaseUrl: result.data.DATABASE_URL,
		port: result.data.PORT,
		webDistDir: result.data.WEB_DIST_DIR,
	};
}
