import { assert, describe, expect, it } from 'vite-plus/test';

import { toE123 } from '#/phone';

describe(toE123, () => {
	it.each([
		['+49 30 1234567', '+49 30 1234567'],
		['030 1234567', '+49 30 1234567'],
		['030.1234567', '+49 30 1234567'],
		['02631 / 123-45', '+49 2631 12345'],
		['+49 (0) 2631 / 123-45', '+49 2631 12345'],
		['0049 30 1234567', '+49 30 1234567'],
		['0171 2345678', '+49 171 2345678'],
		['0800 555 01 04', '+49 800 5550104'],
		['+43 1 2345678', '+43 1 2345678'],
		['+1 (213) 373-4253', '+1 213 373 4253'],
	])('writes %s as %s', (typed, written) => {
		expect(toE123(typed)).toBe(written);
	});

	it.each([
		'',
		'nur per E-Mail',
		'0800 FLOWERS',
		'030 1234567 (24h)',
		'02631 1234, 5678',
		'030 1234567 ext. 12',
		'tel: 030 1234567',
		'+49 123',
		'110',
		'112',
		'115',
		'116117',
	])('has no international form for "%s"', (typed) => {
		expect(toE123(typed)).toBeNull();
	});

	it('keeps a written number as it is', () => {
		const written = toE123('02631 / 123-45');
		assert(written !== null);

		expect(toE123(written)).toBe(written);
	});
});
