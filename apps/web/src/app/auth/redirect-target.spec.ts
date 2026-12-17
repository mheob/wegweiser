import { describe, expect, it } from 'vite-plus/test';

import { safeRedirectTarget } from '#/auth/redirect-target';

describe(safeRedirectTarget, () => {
	it('keeps a path of the app', () => {
		expect(safeRedirectTarget('/personen')).toBe('/personen');
		expect(safeRedirectTarget('/personen?seite=2')).toBe('/personen?seite=2');
	});

	it.each([
		'//evil.example',
		String.raw`/\evil.example`,
		'https://evil.example',
		'personen',
		'',
		null,
	])('falls back to the overview for %s', (raw) => {
		expect(safeRedirectTarget(raw)).toBe('/');
	});
});
