import { describe, expect, it } from 'vite-plus/test';

import { formatVersionModule } from '../scripts/write-version.js';

describe(formatVersionModule, () => {
	it('writes the given version', () => {
		expect(formatVersionModule('abc1234')).toContain("export const BUILD_VERSION = 'abc1234';");
	});

	it('defaults to dev', () => {
		expect(formatVersionModule()).toContain("'dev'");
	});

	it('refuses unsafe values', () => {
		expect(() => formatVersionModule("x'; process.exit(1); '")).toThrow('Invalid APP_VERSION');
	});
});
