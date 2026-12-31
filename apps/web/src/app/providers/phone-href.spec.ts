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
		// One slash after the area code is the common German spelling.
		['02631/12345', 'tel:0263112345'],
		['(02631) / 12345', 'tel:0263112345'],
		['(0) 2631 / 12345', 'tel:0263112345'],
		['+49 2631/12345', 'tel:+49263112345'],
		['0049 (0) 2631 / 12345', 'tel:0049263112345'],
		// Words around the number are no part of it.
		['02631 12345 (Büro)', 'tel:0263112345'],
		// 15 digits are the longest number there is; the 00 before a country code is none of them.
		['+49 2631 123456789', 'tel:+492631123456789'],
		['0049 2631 123456789', 'tel:00492631123456789'],
	])('turns %s into %s', (phone, href) => {
		expect(phoneHref(phone)).toBe(href);
	});

	it.each(['', '+', 'auf Anfrage', '+ (0)'])('makes no link of %j', (phone) => {
		expect(phoneHref(phone)).toBeNull();
	});

	it.each([
		'02631 12345 oder 0171 5551234',
		'0800 55501 oder 55502',
		'02631 1234 / 5678',
		'+49 2631 1234 / 5678',
		'02631 / 1234 / 5678',
		'0263112345/46',
		'1234/5678',
		'02631 1234, 5678',
		'02631 1234; 5678',
		'02631 1234 + 5678',
		'0800 55501 Durchwahl 12',
		'+49 2631 1234567890',
	])('makes no link of %j, which may be no single number', (phone) => {
		expect(phoneHref(phone)).toBeNull();
	});
});
