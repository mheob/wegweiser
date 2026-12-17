import { describe, expect, it } from 'vite-plus/test';

import { formatBerlinDate } from '#/index';

describe(formatBerlinDate, () => {
	it('shows the day as dd.MM.yyyy', () => {
		expect(formatBerlinDate(new Date('2027-01-08T10:00:00Z'))).toBe('08.01.2027');
	});

	it('uses the day in Berlin, not in UTC', () => {
		expect(formatBerlinDate(new Date('2026-12-31T23:30:00Z'))).toBe('01.01.2027');
		expect(formatBerlinDate(new Date('2026-07-01T22:30:00Z'))).toBe('02.07.2026');
	});
});
