import { describe, expect, it } from 'vite-plus/test';

import { byAddress } from '#/auth/address';

describe(byAddress, () => {
	it('picks the text of the form of address', () => {
		expect(byAddress({ Sie: 'b', du: 'a' }, 'Sie')).toBe('b');
	});

	it('picks the informal text for "du"', () => {
		expect(byAddress({ Sie: 'b', du: 'a' }, 'du')).toBe('a');
	});
});
