import { describe, expect, it } from 'vite-plus/test';

import { isOverdue, todayInBerlin } from '#/tasks/due-date';

describe(todayInBerlin, () => {
	it('gives the day in Berlin, not the one in UTC', () => {
		expect(todayInBerlin(new Date('2027-01-07T23:30:00Z'))).toBe('2027-01-08');
		expect(todayInBerlin(new Date('2027-06-07T21:59:00Z'))).toBe('2027-06-07');
		expect(todayInBerlin(new Date('2027-06-07T22:00:00Z'))).toBe('2027-06-08');
	});
});

describe(isOverdue, () => {
	it('is true only after the due day, and never without a date', () => {
		expect(isOverdue('2027-01-07', '2027-01-08')).toBe(true);
		expect(isOverdue('2027-01-08', '2027-01-08')).toBe(false);
		expect(isOverdue('2027-01-09', '2027-01-08')).toBe(false);
		expect(isOverdue(null, '2027-01-08')).toBe(false);
	});
});
