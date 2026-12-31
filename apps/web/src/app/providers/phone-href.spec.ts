import { describe, expect, it } from 'vite-plus/test';

import { phoneHref } from '#/providers/phone-href';

describe(phoneHref, () => {
	it.each([
		['+49 2631 12345', 'tel:+49263112345'],
		['+49 800 5550102', 'tel:+498005550102'],
		['+1 213 373 4253', 'tel:+12133734253'],
	])('turns %s into %s', (phone, href) => {
		expect(phoneHref(phone)).toBe(href);
	});

	it.each([
		'',
		'+',
		'auf Anfrage',
		'02631 / 123-45',
		'+49 2631 12345 (24h)',
		'+49 2631 1234, 5678',
	])('makes no link of %j', (phone) => {
		expect(phoneHref(phone)).toBeNull();
	});
});
