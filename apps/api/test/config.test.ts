import { describe, expect, it } from 'vite-plus/test';

import { readConfig } from '../src/config.js';

describe(readConfig, () => {
	it('reads a complete configuration', () => {
		expect(
			readConfig(
				{ DATABASE_URL: 'postgres://u:p@h:5432/d', PORT: '8080', WEB_DIST_DIR: '/app/web' },
				'abc1234',
			),
		).toStrictEqual({
			appVersion: 'abc1234',
			databaseUrl: 'postgres://u:p@h:5432/d',
			port: 8080,
			webDistDir: '/app/web',
		});
	});

	it('uses defaults', () => {
		const config = readConfig({ DATABASE_URL: 'postgres://u:p@h:5432/d' });

		expect(config.port).toBe(3000);
		expect(config.webDistDir).toBeUndefined();
	});

	it('names a missing variable', () => {
		expect(() => readConfig({})).toThrow('DATABASE_URL');
	});

	it('never prints the value', () => {
		const env = { DATABASE_URL: 'mysql://u:secret@h/d' };

		expect(() => readConfig(env)).toThrow('DATABASE_URL');
		expect(() => readConfig(env)).not.toThrow('secret');
	});
});
