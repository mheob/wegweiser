import { describe, expect, it } from 'vite-plus/test';

import { phoneHref } from '#/providers/phone-href';

describe(phoneHref, () => {
	it.each([
		['+49 (0) 2631 / 123-45', 'tel:+49263112345'],
		['+49(0)2631 12345', 'tel:+49263112345'],
		['0049 (0) 2631 12345', 'tel:0049263112345'],
		['02631 / 123-45', 'tel:0263112345'],
		['(02631) 12345', 'tel:0263112345'],
		['  0800 555 01 02 ', 'tel:08005550102'],
		['Tel. +49 2631 12345', 'tel:+49263112345'],
		// Without a country code the zero belongs to the number.
		['(0) 2631 12345', 'tel:0263112345'],
		// Only a leading plus is kept.
		['02631+12345', 'tel:0263112345'],
	])('turns %s into %s', (phone, href) => {
		expect(phoneHref(phone)).toBe(href);
	});

	it.each(['', '+', 'auf Anfrage', '+ (0)'])('makes no link of %j', (phone) => {
		expect(phoneHref(phone)).toBeNull();
	});
});
