import { describe, expect, it } from 'vite-plus/test';

import { formOfAddress } from '#/index';

describe(formOfAddress, () => {
	it('uses "du" for the board', () => {
		expect(formOfAddress(['board'])).toBe('du');
		expect(formOfAddress(['admin', 'board'])).toBe('du');
	});

	it('uses "Sie" for everyone else', () => {
		expect(formOfAddress(['property_management'])).toBe('Sie');
		expect(formOfAddress(['admin'])).toBe('Sie');
		expect(formOfAddress([])).toBe('Sie');
	});
});
