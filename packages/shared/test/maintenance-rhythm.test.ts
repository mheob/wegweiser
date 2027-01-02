import { describe, expect, it } from 'vite-plus/test';

import { addDays, continueRhythm, countedDue, rhythmDate, type MaintenanceInterval } from '#/index';

const monthly: MaintenanceInterval = { count: 1, unit: 'month' };
const quarterly: MaintenanceInterval = { count: 3, unit: 'month' };
const yearly: MaintenanceInterval = { count: 1, unit: 'year' };
const fortnightly: MaintenanceInterval = { count: 2, unit: 'week' };

const dates = (start: string, interval: MaintenanceInterval, ns: readonly number[]): string[] =>
	ns.map((n) => rhythmDate(start, interval, n));

describe(addDays, () => {
	it.each([
		['2027-01-31', 1, '2027-02-01'],
		['2027-03-01', -1, '2027-02-28'],
		['2028-02-28', 1, '2028-02-29'],
		['2027-12-31', 1, '2028-01-01'],
		// The clocks change in Berlin on 28 March and 31 October 2027.
		['2027-03-27', 2, '2027-03-29'],
		['2027-10-30', 2, '2027-11-01'],
	])('moves %s by %i days', (date, days, moved) => {
		expect(addDays(date, days)).toBe(moved);
	});
});

describe(rhythmDate, () => {
	it('keeps the day of the start at the end of a month', () => {
		expect(dates('2027-01-31', monthly, [0, 1, 2, 3])).toStrictEqual([
			'2027-01-31',
			'2027-02-28',
			'2027-03-31',
			'2027-04-30',
		]);
		expect(rhythmDate('2027-01-31', monthly, 13)).toBe('2028-02-29');
	});

	it('returns to 29 February in a leap year', () => {
		expect(dates('2028-02-29', yearly, [1, 2, 3, 4])).toStrictEqual([
			'2029-02-28',
			'2030-02-28',
			'2031-02-28',
			'2032-02-29',
		]);
	});

	it('counts weeks in calendar days, across the clock change', () => {
		expect(dates('2027-03-22', fortnightly, [1, 2])).toStrictEqual(['2027-04-05', '2027-04-19']);
		expect(rhythmDate('2027-10-25', fortnightly, 1)).toBe('2027-11-08');
	});

	it('has the start alone for a single date', () => {
		expect(rhythmDate('2027-05-01', { unit: 'once' }, 0)).toBe('2027-05-01');
	});
});

describe(countedDue, () => {
	it('is the original day of a moved date', () => {
		const date = { due: '2027-04-15', originalDue: '2027-03-31' };

		expect(countedDue('2026-12-31', date)).toBe('2027-03-31');
	});

	it('is the moved day when the rhythm starts at it', () => {
		const date = { due: '2027-03-01', originalDue: '2027-03-31' };

		expect(countedDue('2027-03-01', date)).toBe('2027-03-01');
	});
});

describe(continueRhythm, () => {
	const quarterFrom = { due: '2027-03-31', interval: quarterly, start: '2027-03-31' };

	it('passes over the dates that the rhythm has left behind', () => {
		expect(continueRhythm({ ...quarterFrom, closedOn: '2027-10-15' })).toStrictEqual({
			next: '2027-12-31',
			skipped: ['2027-06-30', '2027-09-30'],
		});
	});

	it('continues after the due date when it was done early', () => {
		expect(
			continueRhythm({
				closedOn: '2027-02-15',
				due: '2027-03-01',
				interval: yearly,
				start: '2027-03-01',
			}),
		).toStrictEqual({ next: '2028-03-01', skipped: [] });
	});

	it('passes over a later date it was done on', () => {
		expect(continueRhythm({ ...quarterFrom, closedOn: '2027-06-30' })).toStrictEqual({
			next: '2027-09-30',
			skipped: ['2027-06-30'],
		});
	});

	it('never counts the closed date itself as skipped', () => {
		expect(continueRhythm({ ...quarterFrom, closedOn: '2027-03-31' })).toStrictEqual({
			next: '2027-06-30',
			skipped: [],
		});
	});

	it('counts from the start, not from the date before', () => {
		expect(
			continueRhythm({
				closedOn: '2027-02-28',
				due: '2027-02-28',
				interval: monthly,
				start: '2027-01-31',
			}),
		).toStrictEqual({ next: '2027-03-31', skipped: [] });
	});

	// The rhythm was set anew after the closed date, which is not one of its dates.
	it.each(['2027-05-10', '2027-04-20'])(
		'takes a later start for the closed date, closed on %s',
		(closedOn) => {
			expect(
				continueRhythm({ closedOn, due: '2027-03-31', interval: quarterly, start: '2027-04-30' }),
			).toStrictEqual({ next: '2027-07-30', skipped: [] });
		},
	);

	it('finds no next date for a single one', () => {
		expect(
			continueRhythm({
				closedOn: '2027-06-01',
				due: '2027-05-01',
				interval: { unit: 'once' },
				start: '2027-05-01',
			}),
		).toStrictEqual({ next: null, skipped: [] });
	});
});
