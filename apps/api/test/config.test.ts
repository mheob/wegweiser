import { describe, expect, it } from 'vite-plus/test';

import { readConfig, readDatabaseConfig } from '#/config';

const IDENTITY_ENV = {
	WEG_ADDRESS: 'Musterstraße 1, 12345 Musterstadt',
	WEG_CONTACT_EMAIL: 'beirat@example.org',
};
// Invented example values; the secret is not used anywhere.
const AUTH_ENV = {
	APP_ORIGIN: 'https://beirat.example.org',
	AUTH_SECRET: 'Beispiel-Geheimnis-nur-fuer-Tests-9f3c2a7e',
};
const ENV: Readonly<Record<string, string>> = {
	APP_DATABASE_URL: 'postgres://u:p@localhost:5432/d',
	...AUTH_ENV,
	...IDENTITY_ENV,
};

describe(readConfig, () => {
	it('reads a complete configuration', () => {
		expect(readConfig({ ...ENV, PORT: '8080', WEB_DIST_DIR: '/app/web' }, 'abc1234')).toStrictEqual(
			{
				appOrigin: 'https://beirat.example.org',
				appVersion: 'abc1234',
				authSecret: AUTH_ENV.AUTH_SECRET,
				blobStore: null,
				cronSecret: null,
				databaseUrl: 'postgres://u:p@localhost:5432/d',
				fileStorageDir: undefined,
				identity: {
					address: 'Musterstraße 1, 12345 Musterstadt',
					contactEmail: 'beirat@example.org',
				},
				mail: null,
				port: 8080,
				scheduler: 'off',
				sso: {},
				webDistDir: '/app/web',
			},
		);
	});

	it('uses defaults', () => {
		const config = readConfig(ENV);

		expect(config.port).toBe(3000);
		expect(config.webDistDir).toBeUndefined();
	});

	it('names a missing variable', () => {
		expect(() => readConfig({})).toThrow('APP_DATABASE_URL');
	});

	it('never prints the value', () => {
		const env = { ...ENV, APP_DATABASE_URL: 'mysql://u:secret@h/d' };

		expect(() => readConfig(env)).toThrow('APP_DATABASE_URL');
		expect(() => readConfig(env)).not.toThrow('secret');
	});

	it("reads the app's connection from APP_DATABASE_URL", () => {
		const env = { ...ENV, DATABASE_URL: 'postgres://owner:p@localhost:5432/d' };

		expect(readConfig(env).databaseUrl).toBe('postgres://u:p@localhost:5432/d');
	});

	it('does not fall back to DATABASE_URL', () => {
		const { APP_DATABASE_URL: url, ...rest } = ENV;

		expect(() => readConfig({ ...rest, DATABASE_URL: url })).toThrow('APP_DATABASE_URL');
	});

	it.each(Object.keys(IDENTITY_ENV))('requires %s', (name) => {
		const { [name]: _omitted, ...env } = ENV;

		expect(() => readConfig(env)).toThrow(name);
	});

	it.each(Object.keys(IDENTITY_ENV))('rejects an empty %s', (name) => {
		expect(() => readConfig({ ...ENV, [name]: '' })).toThrow(name);
	});

	it('rejects an invalid contact e-mail without printing it', () => {
		const env = { ...ENV, WEG_CONTACT_EMAIL: 'not-an-email-value' };

		expect(() => readConfig(env)).toThrow('WEG_CONTACT_EMAIL');
		expect(() => readConfig(env)).not.toThrow('not-an-email-value');
	});

	it('does not name the variables that are fine', () => {
		expect(() => readConfig({ ...ENV, WEG_CONTACT_EMAIL: 'not-an-email' })).not.toThrow(
			'WEG_ADDRESS',
		);
	});

	// The alt text of the logo comes from the message catalog now; an old environment must still start.
	it('ignores the retired WEG_LOGO_ALT', () => {
		expect(readConfig({ ...ENV, WEG_LOGO_ALT: 'Logo der WEG' }).identity).toStrictEqual({
			address: 'Musterstraße 1, 12345 Musterstadt',
			contactEmail: 'beirat@example.org',
		});
	});

	it('requires the app origin and the auth secret', () => {
		const { APP_ORIGIN: _origin, AUTH_SECRET: _secret, ...env } = ENV;

		expect(() => readConfig(env)).toThrow('APP_ORIGIN');
		expect(() => readConfig(env)).toThrow('AUTH_SECRET');
	});

	it('refuses a short secret without printing it', () => {
		const env = { ...ENV, AUTH_SECRET: 'kurz-und-geheim' };

		expect(() => readConfig(env)).toThrow('AUTH_SECRET');
		expect(() => readConfig(env)).not.toThrow('kurz-und-geheim');
	});

	it.each([
		'https://beirat.example.org/app',
		'https://beirat.example.org/',
		'http://beirat.example.org',
		'http://localhost',
		'beirat.example.org',
	])('refuses the origin %s', (origin) => {
		expect(() => readConfig({ ...ENV, APP_ORIGIN: origin })).toThrow('APP_ORIGIN');
	});

	it('accepts http://localhost with a port', () => {
		expect(readConfig({ ...ENV, APP_ORIGIN: 'http://localhost:4200' }).appOrigin).toBe(
			'http://localhost:4200',
		);
	});

	it('needs both values of a provider', () => {
		const env = { ...ENV, GOOGLE_CLIENT_ID: 'beispiel-client-id' };

		expect(() => readConfig(env)).toThrow('GOOGLE_CLIENT_ID');
		expect(() => readConfig(env)).toThrow('GOOGLE_CLIENT_SECRET');
		expect(() => readConfig(env)).not.toThrow('MICROSOFT');
		expect(() => readConfig({ ...ENV, MICROSOFT_CLIENT_SECRET: 'geheim' })).toThrow(
			'MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET',
		);
	});

	it('names an incomplete provider together with the other problems', () => {
		const { AUTH_SECRET: _secret, ...rest } = ENV;
		const env = { ...rest, GOOGLE_CLIENT_ID: 'beispiel-client-id' };

		expect(() => readConfig(env)).toThrow('AUTH_SECRET');
		expect(() => readConfig(env)).toThrow('GOOGLE_CLIENT_SECRET');
	});

	it('reads both values of a provider', () => {
		const config = readConfig({
			...ENV,
			GOOGLE_CLIENT_ID: 'beispiel-client-id',
			GOOGLE_CLIENT_SECRET: 'beispiel-client-secret',
		});

		expect(config.sso).toStrictEqual({
			google: { clientId: 'beispiel-client-id', clientSecret: 'beispiel-client-secret' },
		});
	});
});

describe('the configuration of the jobs', () => {
	it('refuses a short cron secret without printing it', () => {
		const env = { ...ENV, CRON_SECRET: 'kurz' };

		expect(() => readConfig(env)).toThrow('CRON_SECRET');
		expect(() => readConfig(env)).not.toThrow('kurz');
	});

	it('reads the cron secret', () => {
		const secret = 'b'.repeat(64);

		expect(readConfig({ ...ENV, CRON_SECRET: secret }).cronSecret).toBe(secret);
	});

	it('reads the scheduler switch', () => {
		expect(readConfig({ ...ENV, SCHEDULER: 'internal' }).scheduler).toBe('internal');
		expect(readConfig(ENV).scheduler).toBe('off');
		expect(() => readConfig({ ...ENV, SCHEDULER: 'sometimes' })).toThrow('SCHEDULER');
	});
});

describe('the file storage configuration', () => {
	it('reads the folder', () => {
		expect(readConfig({ ...ENV, FILE_STORAGE_DIR: '/app/files' }).fileStorageDir).toBe(
			'/app/files',
		);
		expect(readConfig(ENV).fileStorageDir).toBeUndefined();
	});

	it('rejects an empty folder', () => {
		expect(() => readConfig({ ...ENV, FILE_STORAGE_DIR: '' })).toThrow('FILE_STORAGE_DIR');
	});

	// Invented example values.
	const folder = { FILE_STORAGE_DIR: '/app/files' };
	const store = { BLOB_STORE_ID: 'store_beispiel' };
	const token = { BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_beispiel_geheim' };

	it('reads the Blob store by its id or its token', () => {
		expect(readConfig({ ...ENV, ...store }).blobStore).toStrictEqual({ storeId: 'store_beispiel' });
		expect(readConfig({ ...ENV, ...token }).blobStore).toStrictEqual({
			token: 'vercel_blob_rw_beispiel_geheim',
		});
		expect(readConfig(ENV).blobStore).toBeNull();
		expect(readConfig({ ...ENV, ...folder }).blobStore).toBeNull();
	});

	it.each(['BLOB_STORE_ID', 'BLOB_READ_WRITE_TOKEN'])('rejects an empty %s', (name) => {
		expect(() => readConfig({ ...ENV, [name]: '' })).toThrow(name);
	});

	// It becomes part of a host name that gets the sign-in token.
	it.each(['example.org/', ' ', 'store_a b'])('refuses the store id "%s"', (id) => {
		expect(() => readConfig({ ...ENV, BLOB_STORE_ID: id })).toThrow('BLOB_STORE_ID');
	});

	it.each([
		['FILE_STORAGE_DIR, BLOB_STORE_ID', { ...folder, ...store }],
		['FILE_STORAGE_DIR, BLOB_READ_WRITE_TOKEN', { ...folder, ...token }],
		// With both, the SDK would use the token's store whenever it finds no sign-in for the other.
		['BLOB_STORE_ID, BLOB_READ_WRITE_TOKEN', { ...store, ...token }],
		['FILE_STORAGE_DIR, BLOB_STORE_ID, BLOB_READ_WRITE_TOKEN', { ...folder, ...store, ...token }],
	])('refuses %s together, without a value', (names, storage: Readonly<Record<string, string>>) => {
		const read = (): unknown => readConfig({ ...ENV, ...storage });

		expect(read).toThrow(
			`Invalid configuration: ${names} (set only one of FILE_STORAGE_DIR, BLOB_STORE_ID and BLOB_READ_WRITE_TOKEN)`,
		);
		expect(read).not.toThrow(/beispiel|geheim|\/app\/files/u);
	});
});

describe('the mail configuration', () => {
	// Invented example values.
	const mailEnv = {
		MAIL_FROM: 'noreply@example.org',
		SCALEWAY_PROJECT_ID: '11111111-1111-4111-8111-111111111111',
		SCALEWAY_SECRET_KEY: 'geheimer-schluessel',
	};

	it('needs all three mail values', () => {
		const env = { ...ENV, SCALEWAY_SECRET_KEY: 'geheimer-schluessel' };

		expect(() => readConfig(env)).toThrow('MAIL_FROM, SCALEWAY_PROJECT_ID, SCALEWAY_SECRET_KEY');
		expect(() => readConfig(env)).not.toThrow('geheimer-schluessel');
	});

	it.each(['MAIL_FROM', 'SCALEWAY_PROJECT_ID'])('refuses an invalid %s', (name) => {
		expect(() => readConfig({ ...ENV, ...mailEnv, [name]: 'ungültig' })).toThrow(name);
	});

	it('reads the mail configuration', () => {
		expect(readConfig({ ...ENV, ...mailEnv }).mail).toStrictEqual({
			from: 'noreply@example.org',
			scaleway: {
				projectId: '11111111-1111-4111-8111-111111111111',
				secretKey: 'geheimer-schluessel',
			},
		});
		expect(readConfig(ENV).mail).toBeNull();
	});
});

describe(readDatabaseConfig, () => {
	it('needs only DATABASE_URL', () => {
		expect(readDatabaseConfig({ DATABASE_URL: 'postgres://u:p@localhost:5432/d' })).toStrictEqual({
			databaseUrl: 'postgres://u:p@localhost:5432/d',
		});
	});

	it('names a missing DATABASE_URL', () => {
		expect(() => readDatabaseConfig({})).toThrow('DATABASE_URL');
	});

	it('never prints the value', () => {
		expect(() => readDatabaseConfig({ DATABASE_URL: 'mysql://u:secret@h/d' })).not.toThrow(
			'secret',
		);
	});
});

// The URL the app and the URL the migrations connect with.
const read = (url: string): readonly string[] => [
	readConfig({ ...ENV, APP_DATABASE_URL: url }).databaseUrl,
	readDatabaseConfig({ DATABASE_URL: url }).databaseUrl,
];

describe('database TLS', () => {
	const remote = 'postgres://u:p%2B%3D@db.example.org/d';

	it.each([
		'',
		'?sslmode=disable',
		'?sslmode=require',
		'?sslmode=verify-ca',
		'?uselibpqcompat=true&sslmode=require',
	])('verifies the certificate of a remote host, given "%s"', (query) => {
		const expected = `${remote}?sslmode=verify-full`;

		expect(read(`${remote}${query}`)).toStrictEqual([expected, expected]);
	});

	it('keeps the other parameters', () => {
		const [url] = read(`${remote}?sslmode=require&channel_binding=require`);

		expect(url).toBe(`${remote}?sslmode=verify-full&channel_binding=require`);
	});

	it('checks the host that the host parameter names', () => {
		const [url] = read('postgres://u:p@localhost/d?host=db.example.org');

		expect(url).toBe('postgres://u:p@localhost/d?host=db.example.org&sslmode=verify-full');
	});

	it.each(['localhost', '127.0.0.1', '[::1]', 'db'])(
		'leaves the local host %s as it is',
		(host) => {
			const url = `postgres://u:p@${host}:5432/d`;

			expect(read(url)).toStrictEqual([url, url]);
		},
	);
});
