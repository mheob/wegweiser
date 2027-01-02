import { describe, expect, it } from 'vite-plus/test';

import {
	confirmWeeksSchema,
	createMaintenanceSchema,
	dropWeeksSchema,
	isoWeekOf,
	isWeekly,
	maintenanceConfirmationSchema,
	maintenanceInputSchema,
	missingFrom,
	missingWeeks,
	needsAppointment,
	resetWeeksSchema,
	updateMaintenanceSchema,
	weeklyLogSchema,
	weeksOfYear,
	weekStartOf,
	weekStatus,
	yearSummary,
	type WeeklyLog,
	type WeekMark,
} from '#/index';

const mark = (week: string, state: WeekMark['state']): WeekMark => ({
	confirmationId: null,
	note: null,
	reason: state === 'dropped' ? 'Feiertag' : null,
	result: state === 'confirmed' ? 'no_findings' : null,
	state,
	week,
});

const log: WeeklyLog = {
	marks: [mark('2027-01-11', 'confirmed'), mark('2027-01-18', 'dropped')],
	// Given out of order on purpose: a gap from 8 February to 14 March.
	periods: [
		{ from: '2027-03-15', to: null },
		{ from: '2027-01-04', to: '2027-02-01' },
	],
};

describe(weekStartOf, () => {
	it.each([
		['2027-01-03', '2026-12-28'],
		['2027-01-04', '2027-01-04'],
		['2027-03-28', '2027-03-22'],
		['2028-03-01', '2028-02-28'],
	])('gives the Monday of %s', (day, week) => {
		expect(weekStartOf(day)).toBe(week);
	});
});

describe(isoWeekOf, () => {
	it.each([
		['2026-12-28', 2026, 53],
		['2027-01-04', 2027, 1],
		['2024-12-30', 2025, 1],
		['2027-12-27', 2027, 52],
	])('numbers the week of %s', (week, year, number) => {
		expect(isoWeekOf(week)).toStrictEqual({ week: number, year });
	});
});

describe(weeksOfYear, () => {
	it('lists the Mondays of the calendar weeks', () => {
		const weeks = weeksOfYear(2026);

		expect(weeks).toHaveLength(53);
		expect(weeks[0]).toBe('2025-12-29');
		expect(weeks.at(-1)).toBe('2026-12-28');
		expect(weeksOfYear(2027)).toHaveLength(52);
		expect(weeksOfYear(2027)[0]).toBe('2027-01-04');
	});
});

describe(missingFrom, () => {
	it.each([
		['2026-12-28', '2027-02-10'],
		['2027-01-25', '2027-02-10'],
		['2027-02-01', '2027-03-10'],
		['2026-11-30', '2027-01-10'],
	])('is the 10th after the month of the Sunday: %s', (week, day) => {
		expect(missingFrom(week)).toBe(day);
	});
});

describe(weekStatus, () => {
	it('is not entered yet until the 10th of the next month, then missing', () => {
		expect(weekStatus('2027-01-25', log, '2027-02-09')).toBe('pending');
		expect(weekStatus('2027-01-25', log, '2027-02-10')).toBe('missing');
	});

	it('takes the running week as pending and a later one as ahead', () => {
		expect(weekStatus('2027-01-25', log, '2027-01-31')).toBe('pending');
		expect(weekStatus('2027-02-01', log, '2027-01-31')).toBe('ahead');
	});

	it('says what was marked', () => {
		expect(weekStatus('2027-01-11', log, '2027-04-01')).toBe('confirmed');
		expect(weekStatus('2027-01-18', log, '2027-04-01')).toBe('dropped');
	});

	it.each(['2026-12-28', '2027-02-08', '2027-03-08'])(
		'is inactive outside every period: %s',
		(week) => {
			expect(weekStatus(week, log, '2027-04-01')).toBe('inactive');
		},
	);

	it('counts the last week of a period', () => {
		expect(weekStatus('2027-02-01', log, '2027-04-01')).toBe('missing');
		expect(weekStatus('2027-03-15', log, '2027-03-15')).toBe('pending');
	});
});

describe(missingWeeks, () => {
	it('lists the missing weeks of all periods, oldest first', () => {
		expect(missingWeeks(log, '2027-04-10')).toStrictEqual([
			'2027-01-04',
			'2027-01-25',
			'2027-02-01',
			'2027-03-15',
			'2027-03-22',
		]);
	});

	it('is empty without a period', () => {
		expect(missingWeeks({ marks: [], periods: [] }, '2027-04-10')).toStrictEqual([]);
	});
});

describe(yearSummary, () => {
	it('counts the confirmed and the missing weeks of a year', () => {
		expect(yearSummary(log, 2027, '2027-03-10')).toStrictEqual({
			confirmed: 1,
			missing: ['2027-01-04', '2027-01-25', '2027-02-01'],
			total: 4,
		});
		expect(yearSummary(log, 2026, '2027-03-10')).toStrictEqual({
			confirmed: 0,
			missing: [],
			total: 0,
		});
	});
});

const weekly = { count: 1, unit: 'week' } as const;

describe('weekly entries', () => {
	const input = {
		announceDays: null,
		interval: weekly,
		kind: 'own_check',
		name: 'Wochenkontrolle',
		note: null,
		performer: 'house_staff',
		place: 'Gelände',
		providerId: null,
		reportExpected: false,
		responsibleIds: [],
	};

	it('are the entries that come round every week', () => {
		expect(isWeekly(weekly)).toBe(true);
		expect(isWeekly({ count: 2, unit: 'week' })).toBe(false);
		expect(isWeekly({ count: 1, unit: 'month' })).toBe(false);
		expect(isWeekly({ unit: 'once' })).toBe(false);
		expect(needsAppointment(weekly)).toBe(false);
	});

	it.each([
		['input', maintenanceInputSchema, {}],
		['create', createMaintenanceSchema, { due: '2027-01-06' }],
		['update', updateMaintenanceSchema, { revision: 1 }],
	])('expect no report and no outage: %s', (_name, schema, extra) => {
		const takes = (changes: Readonly<object>): boolean =>
			schema.safeParse({ ...input, ...extra, ...changes }).success;

		expect(takes({})).toBe(true);
		expect(takes({ reportExpected: true })).toBe(false);
		expect(takes({ announceDays: 0 })).toBe(false);
		expect(
			takes({ announceDays: 0, interval: { count: 2, unit: 'week' }, reportExpected: true }),
		).toBe(true);
	});
});

const week = { note: null, result: 'no_findings', week: '2027-01-04' };
const takes = (weeks: readonly object[]): boolean =>
	confirmWeeksSchema.safeParse({ revision: 1, weeks }).success;
const weekList = (count: number): string[] =>
	[2027, 2028, 2029].flatMap((year) => weeksOfYear(year)).slice(0, count);
const confirmedWeek = (day: string): object => ({ ...week, week: day });

describe('the request to confirm weeks', () => {
	it('takes weeks with their result, and a trimmed note', () => {
		const request = { revision: 1, weeks: [{ ...week, note: ' Tür klemmt ', result: 'defect' }] };

		expect(confirmWeeksSchema.parse(request).weeks[0]?.note).toBe('Tür klemmt');
	});

	it('takes 1 to 106 weeks', () => {
		expect(takes([])).toBe(false);
		expect(takes(weekList(106).map((day) => confirmedWeek(day)))).toBe(true);
		expect(takes(weekList(107).map((day) => confirmedWeek(day)))).toBe(false);
	});

	it.each([
		[[week, week]],
		[[{ ...week, week: '2027-01-05' }]],
		[[{ ...week, week: 'nonsense' }]],
		[[{ ...week, result: 'defect' }]],
		[[{ ...week, note: ' ', result: 'defect' }]],
		[[{ ...week, note: 'a'.repeat(2001) }]],
		[[{ ...week, extra: 1 }]],
	])('refuses %j', (weeks) => {
		expect(takes(weeks)).toBe(false);
	});

	// A first week is entered as any day from 2000 on, and its Monday can be in the year before.
	it.each([
		['1999-12-20', false],
		[weekStartOf('2000-01-01'), true],
		[weekStartOf('2000-01-02'), true],
		['2000-01-03', true],
		[weekStartOf('2099-12-31'), true],
		['2100-01-04', false],
	])('takes the Mondays of all first weeks that can be entered: %s is %s', (day, accepted) => {
		expect(takes([confirmedWeek(day)])).toBe(accepted);
	});

	it('needs the revision', () => {
		expect(confirmWeeksSchema.safeParse({ weeks: [week] }).success).toBe(false);
	});
});

describe('the requests to drop and to take back weeks', () => {
	const drop = { reason: 'Feiertag', revision: 1, weeks: ['2027-01-04'] };
	const reset = { revision: 1, weeks: ['2027-01-04'] };

	it('take weeks, and a drop its reason', () => {
		expect(dropWeeksSchema.parse(drop)).toStrictEqual(drop);
		expect(resetWeeksSchema.parse(reset)).toStrictEqual(reset);
		expect(dropWeeksSchema.safeParse(reset).success).toBe(false);
		expect(dropWeeksSchema.safeParse({ ...drop, reason: ' ' }).success).toBe(false);
		expect(dropWeeksSchema.safeParse({ ...drop, reason: 'a'.repeat(501) }).success).toBe(false);
	});

	it.each([[[]], [['2027-01-04', '2027-01-04']], [['2027-01-05']], [weekList(107)]])(
		'refuse the weeks %j',
		(weeks) => {
			expect(dropWeeksSchema.safeParse({ ...drop, weeks }).success).toBe(false);
			expect(resetWeeksSchema.safeParse({ ...reset, weeks }).success).toBe(false);
		},
	);
});

describe('weekly responses', () => {
	it('read a log and a confirmation', () => {
		const confirmation = {
			createdAt: '2027-02-01T08:00:00.000Z',
			createdBy: {
				active: true,
				id: '9c858901-8a57-4791-81fe-4c455b099bc9',
				name: 'Alex Beispiel',
			},
			files: [],
			id: '3b241101-e2bb-4255-8caf-4136c566a962',
		};

		expect(weeklyLogSchema.parse(log)).toStrictEqual(log);
		expect(maintenanceConfirmationSchema.parse(confirmation)).toStrictEqual(confirmation);
	});
});
