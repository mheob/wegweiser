import { z } from 'zod';

import { withVerifiedTls } from '#/db/connection-url';
import { BUILD_VERSION } from '#/version';

const DEFAULT_PORT = 3000;
const MAX_PORT = 65_535;
// Better Auth needs at least 32 characters; `openssl rand -base64 32` gives 44.
const MIN_AUTH_SECRET_LENGTH = 32;
// `openssl rand -hex 32` gives 64.
const MIN_CRON_SECRET_LENGTH = 32;

const databaseUrlSchema = z.url({ protocol: /^postgres(?:ql)?$/u }).transform(withVerifiedTls);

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

// Each SSO provider and the mail service need all of their variables or none.
const ENV_GROUPS = [
	['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
	['MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET'],
	['MAIL_FROM', 'SCALEWAY_PROJECT_ID', 'SCALEWAY_SECRET_KEY'],
] as const;

// Where the files are stored: one of them, or none.
const STORAGE_NAMES = ['FILE_STORAGE_DIR', 'BLOB_STORE_ID', 'BLOB_READ_WRITE_TOKEN'] as const;
const ONE_STORAGE = 'set only one of FILE_STORAGE_DIR, BLOB_STORE_ID and BLOB_READ_WRITE_TOKEN';

const envSchema = z
	.object({
		APP_DATABASE_URL: databaseUrlSchema,
		APP_ORIGIN: z.string().refine(isAppOrigin),
		AUTH_SECRET: z.string().min(MIN_AUTH_SECRET_LENGTH),
		BLOB_READ_WRITE_TOKEN: optionalValue,
		// Part of the host name that the app signs in to.
		BLOB_STORE_ID: z
			.string()
			.regex(/^[\w-]+$/u)
			.optional(),
		CRON_SECRET: z.string().min(MIN_CRON_SECRET_LENGTH).optional(),
		FILE_STORAGE_DIR: z.string().min(1).optional(),
		GOOGLE_CLIENT_ID: optionalValue,
		GOOGLE_CLIENT_SECRET: optionalValue,
		MAIL_FROM: z.email().optional(),
		MICROSOFT_CLIENT_ID: optionalValue,
		MICROSOFT_CLIENT_SECRET: optionalValue,
		PORT: z.coerce.number().int().min(1).max(MAX_PORT).default(DEFAULT_PORT),
		SCALEWAY_PROJECT_ID: z.uuid().optional(),
		SCALEWAY_SECRET_KEY: optionalValue,
		SCHEDULER: z.enum(['internal', 'off']).default('off'),
		WEB_DIST_DIR: z.string().min(1).optional(),
		WEG_ADDRESS: z.string().min(1),
		WEG_CONTACT_EMAIL: z.email(),
	})
	.superRefine(
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Zod's context collects the issues
		(env, context) => {
			for (const group of ENV_GROUPS) {
				const missing = group.filter((name) => env[name] === undefined);
				if (missing.length > 0 && missing.length < group.length) {
					for (const name of group)
						context.addIssue({ code: 'custom', message: 'all or none', path: [name] });
				}
			}
			const storages = STORAGE_NAMES.filter((name) => env[name] !== undefined);
			if (storages.length > 1) {
				for (const name of storages)
					context.addIssue({ code: 'custom', message: ONE_STORAGE, path: [name] });
			}
		},
		// Also when another variable failed, so that one error names every problem.
		{ when: () => true },
	);

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- only reads the Zod error
function invalidNames(error: z.ZodError): string {
	const { fieldErrors } = z.flattenError(error);
	const names = Object.keys(fieldErrors).join(', ');
	// Each of these is fine by itself, so the names alone would not tell what is wrong.
	const twoStorages = Object.values(fieldErrors).flat().includes(ONE_STORAGE);
	return twoStorages ? `${names} (${ONE_STORAGE})` : names;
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

/**
 * @param from - The sender's address, if set.
 * @param projectId - The Scaleway project, if set.
 * @param secretKey - The Scaleway key, if set. The schema has checked that all or none are set.
 * @returns The mail configuration, or `null` when mail is off.
 */
function mailConfig(
	from: string | undefined,
	projectId: string | undefined,
	secretKey: string | undefined,
): MailConfig | null {
	if (from === undefined || projectId === undefined || secretKey === undefined) return null;
	return { from, scaleway: { projectId, secretKey } };
}

/**
 * @param storeId - The id of the store, if set.
 * @param token - Its token, if set. The schema has checked that not both are set.
 * @returns The store, or `null` without one.
 */
function blobStoreConfig(
	storeId: string | undefined,
	token: string | undefined,
): BlobStoreConfig | null {
	if (storeId !== undefined) return { storeId };
	return token === undefined ? null : { token };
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

/** The mail service. The key is secret: never logged. */
export interface MailConfig {
	/** The sender's address. */
	readonly from: string;
	readonly scaleway: { readonly projectId: string; readonly secretKey: string };
}

/**
 * The Vercel Blob store: its id on Vercel, where the function signs in with a short-lived token of
 * its own, or a token that also names the store. The token is secret: never logged.
 */
export type BlobStoreConfig = { readonly storeId: string } | { readonly token: string };

export interface AppConfig {
	/** The store of the files, or null: then `fileStorageDir` decides. */
	readonly blobStore: BlobStoreConfig | null;
	/** What the caller of `GET /api/jobs/:name` must send, or null: no job over HTTP. Never logged. */
	readonly cronSecret: string | null;
	/** The connection of the role `wegweiser_app`, which cannot change the history. */
	readonly databaseUrl: string;
	/** The folder of the disk storage. Never set together with `blobStore`. */
	readonly fileStorageDir: string | undefined;
	readonly identity: WegIdentityConfig;
	readonly appVersion: string;
	/** The origin the browser sees, for example `https://beirat.weg-ths.de`. */
	readonly appOrigin: string;
	/** Signs and encrypts Better Auth's cookies and secrets. Secret: never logged. */
	readonly authSecret: string;
	/** Null while no mail service is set up: no mail goes out. */
	readonly mail: MailConfig | null;
	readonly port: number;
	/** `internal` runs the jobs in this process, for a host without its own scheduler. */
	readonly scheduler: 'internal' | 'off';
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
		blobStore: blobStoreConfig(data.BLOB_STORE_ID, data.BLOB_READ_WRITE_TOKEN),
		cronSecret: data.CRON_SECRET ?? null,
		databaseUrl: data.APP_DATABASE_URL,
		fileStorageDir: data.FILE_STORAGE_DIR,
		identity: {
			address: data.WEG_ADDRESS,
			contactEmail: data.WEG_CONTACT_EMAIL,
		},
		mail: mailConfig(data.MAIL_FROM, data.SCALEWAY_PROJECT_ID, data.SCALEWAY_SECRET_KEY),
		port: data.PORT,
		scheduler: data.SCHEDULER,
		sso: {
			...ssoClient('google', data.GOOGLE_CLIENT_ID, data.GOOGLE_CLIENT_SECRET),
			...ssoClient('microsoft', data.MICROSOFT_CLIENT_ID, data.MICROSOFT_CLIENT_SECRET),
		},
		webDistDir: data.WEB_DIST_DIR,
	};
}
