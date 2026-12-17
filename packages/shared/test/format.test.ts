import { describe, expect, it } from 'vite-plus/test';

import { formatBerlinDate, intlTag } from '#/index';

describe(formatBerlinDate, () => {
	it('shows the day as dd.MM.yyyy', () => {
		expect(formatBerlinDate(new Date('2027-01-08T10:00:00Z'))).toBe('08.01.2027');
	});

	it('writes a German date as dd.MM.yyyy in Berlin time', () => {
		expect(formatBerlinDate(new Date('2027-01-07T23:30:00Z'))).toBe('08.01.2027');
		expect(formatBerlinDate(new Date('2027-01-07T23:30:00Z'), 'de')).toBe('08.01.2027');
	});

	it('writes an English date with the month name, so it cannot be read two ways', () => {
		expect(formatBerlinDate(new Date('2027-01-07T23:30:00Z'), 'en')).toBe('8 January 2027');
	});

	it('uses the day in Berlin, not in UTC', () => {
		expect(formatBerlinDate(new Date('2026-12-31T23:30:00Z'))).toBe('01.01.2027');
		expect(formatBerlinDate(new Date('2026-07-01T22:30:00Z'))).toBe('02.07.2026');
	});
});

describe(intlTag, () => {
	it('gives the BCP 47 tag used for formatting', () => {
		expect(intlTag('de')).toBe('de-DE');
		expect(intlTag('en')).toBe('en-GB');
	});
});
