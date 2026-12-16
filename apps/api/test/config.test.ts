import { describe, expect, it } from 'vite-plus/test';

import { readConfig, readDatabaseConfig } from '#/config';

const IDENTITY_ENV = {
	WEG_ADDRESS: 'Musterstraße 1, 12345 Musterstadt',
	WEG_CONTACT_EMAIL: 'beirat@example.org',
	WEG_LOGO_ALT: 'Logo der WEG Musterstraße 1',
};
const ENV: Readonly<Record<string, string>> = {
	DATABASE_URL: 'postgres://u:p@h:5432/d',
	...IDENTITY_ENV,
};

describe(readConfig, () => {
	it('reads a complete configuration', () => {
		expect(readConfig({ ...ENV, PORT: '8080', WEB_DIST_DIR: '/app/web' }, 'abc1234')).toStrictEqual(
			{
				appVersion: 'abc1234',
				databaseUrl: 'postgres://u:p@h:5432/d',
				identity: {
					address: 'Musterstraße 1, 12345 Musterstadt',
					contactEmail: 'beirat@example.org',
					logoAlt: 'Logo der WEG Musterstraße 1',
				},
				port: 8080,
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
		expect(() => readConfig({})).toThrow('DATABASE_URL');
	});

	it('never prints the value', () => {
		const env = { ...ENV, DATABASE_URL: 'mysql://u:secret@h/d' };

		expect(() => readConfig(env)).toThrow('DATABASE_URL');
		expect(() => readConfig(env)).not.toThrow('secret');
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
		expect(() => readConfig({ ...ENV, WEG_LOGO_ALT: '' })).not.toThrow('WEG_ADDRESS');
	});
});

describe(readDatabaseConfig, () => {
	it('needs only DATABASE_URL', () => {
		expect(readDatabaseConfig({ DATABASE_URL: 'postgres://u:p@h:5432/d' })).toStrictEqual({
			databaseUrl: 'postgres://u:p@h:5432/d',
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
