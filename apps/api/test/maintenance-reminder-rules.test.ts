/* oxlint-disable typescript/prefer-readonly-parameter-types -- entries and the rows of a table are mutable types */
import type { ListedMaintenance, MaintenanceDate, WeekMark } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { dueReminders, reminderRecipients } from '#/maintenance/maintenance-reminder-rules';

const DATE_ID = '00000000-0000-4000-8000-000000000001';
const NO_PAST: ReadonlySet<string> = new Set();
const ENDED = '2027-01-01T09:00:00.000Z';
const APPOINTMENT = { date: '2027-05-20', time: null };
const OUTAGE = { from: { date: '2027-05-25', time: null }, text: 'Aufzug 1', until: null };

const OPEN_DATE: MaintenanceDate = {
	announcedOn: null,
	appointment: null,
	doneOn: null,
	dropReason: null,
	due: '2027-03-31',
	files: [],
	id: DATE_ID,
	note: null,
	originalDue: '2027-03-31',
	outage: null,
	participants: null,
	reportSeenAt: null,
	result: null,
	state: 'open',
};

/** What differs from a quarterly inspection by a provider, due on 31 March 2027. */
type Changes = Readonly<Partial<ListedMaintenance>>;

/**
 * @param changes - What differs in the entry.
 * @param date - What differs in its date.
 * @returns The entry.
 */
function entryOf(
	changes: Changes = {},
	date: Readonly<Partial<MaintenanceDate>> = {},
): ListedMaintenance {
	return {
		announceDays: null,
		dates: [{ ...OPEN_DATE, ...date }],
		endedAt: null,
		id: '00000000-0000-4000-8000-000000000002',
		interval: { count: 3, unit: 'month' },
		kind: 'inspection',
		name: 'Aufzug',
		note: null,
		performer: 'provider',
		place: 'Haus 1',
		provider: null,
		reportExpected: false,
		responsible: [],
		revision: 1,
		rhythmStart: '2027-03-31',
		weekly: null,
		...changes,
	};
}

/**
 * @param entry - An entry.
 * @param today - The day.
 * @returns The kinds and keys of its reminders.
 */
function keysOf(entry: Readonly<ListedMaintenance>, today: string): string[] {
	return dueReminders(entry, NO_PAST, today).map(({ key, kind }) => `${kind} ${key}`);
}

/**
 * @param from - The first week.
 * @param confirmed - The Mondays of the confirmed weeks.
 * @returns A weekly entry.
 */
function weekly(from: string, confirmed: readonly string[] = []): ListedMaintenance {
	const marks = confirmed.map((week): WeekMark => ({
		confirmationId: DATE_ID,
		note: null,
		reason: null,
		result: 'no_findings',
		state: 'confirmed',
		week,
	}));
	return entryOf({
		dates: [],
		interval: { count: 1, unit: 'week' },
		weekly: { marks, periods: [{ from, to: null }] },
	});
}

describe('the reminder of a missing appointment', () => {
	const expected = [`appointment ${DATE_ID}:2027-03-31`];

	it.each([
		['2027-02-28', []],
		['2027-03-01', expected],
		['2027-03-31', expected],
		['2027-04-01', [`overdue ${DATE_ID}:2027-03-31`]],
	])('on %s', (today, keys) => {
		expect(keysOf(entryOf(), today)).toStrictEqual(keys);
	});

	it.each<[string, Changes, string[]]>([
		['the property management', { performer: 'property_management' }, expected],
		['the house staff', { performer: 'house_staff' }, []],
		['once', { interval: { unit: 'once' } }, expected],
		['every two months', { interval: { count: 2, unit: 'month' } }, []],
		['ended', { endedAt: ENDED }, []],
	])('with %s', (_case, changes, keys) => {
		expect(keysOf(entryOf(changes), '2027-03-10')).toStrictEqual(keys);
	});

	it('is not due with an appointment', () => {
		expect(keysOf(entryOf({}, { appointment: APPOINTMENT }), '2027-03-10')).toStrictEqual([]);
	});
});

describe('the reminder to announce an outage', () => {
	const due = { due: '2027-06-30' };

	it.each([
		['2027-05-12', []],
		['2027-05-13', [`announce ${DATE_ID}:2027-05-20`]],
		['2027-05-20', [`announce ${DATE_ID}:2027-05-20`]],
		['2027-05-21', []],
	])('counts from the appointment on %s', (today, keys) => {
		const entry = entryOf({ announceDays: 7 }, { ...due, appointment: APPOINTMENT });

		expect(keysOf(entry, today)).toStrictEqual(keys);
	});

	it('counts from the outage once it is known', () => {
		const entry = entryOf(
			{ announceDays: 7 },
			{ ...due, appointment: APPOINTMENT, outage: OUTAGE },
		);

		expect(keysOf(entry, '2027-05-17')).toStrictEqual([]);
		expect(keysOf(entry, '2027-05-18')).toStrictEqual([`announce ${DATE_ID}:2027-05-25`]);
	});

	it.each<[string, Changes, Partial<MaintenanceDate>]>([
		['announced', { announceDays: 7 }, { announcedOn: '2027-05-01' }],
		['no outage expected', {}, {}],
		['ended', { announceDays: 7, endedAt: ENDED }, {}],
	])('is not due: %s', (_case, changes, date) => {
		const entry = entryOf(changes, { ...due, appointment: APPOINTMENT, ...date });

		expect(keysOf(entry, '2027-05-15')).toStrictEqual([]);
	});
});

describe('the reminder of an overdue date', () => {
	it.each([
		['2027-03-31', []],
		['2027-04-01', [`overdue ${DATE_ID}:2027-03-31`]],
		['2028-04-01', [`overdue ${DATE_ID}:2027-03-31`]],
	])('on %s', (today, keys) => {
		expect(keysOf(entryOf({ performer: 'house_staff' }), today)).toStrictEqual(keys);
	});

	it('is not due for an ended entry', () => {
		expect(keysOf(entryOf({ endedAt: ENDED }), '2027-04-01')).toStrictEqual([]);
	});
});

describe('the reminder of a missing report', () => {
	const done = { doneOn: '2027-03-10', result: 'no_findings', state: 'done' } as const;

	it.each([
		['2027-04-08', []],
		['2027-04-09', [`report ${DATE_ID}`]],
	])('on %s, also for an ended entry', (today, keys) => {
		expect(keysOf(entryOf({ reportExpected: true }, done), today)).toStrictEqual(keys);
		expect(keysOf(entryOf({ endedAt: ENDED, reportExpected: true }, done), today)).toStrictEqual(
			keys,
		);
	});

	it('is not due without an expected report, or once it was seen', () => {
		const seen = { ...done, reportSeenAt: '2027-03-20T09:00:00.000Z' };

		expect(keysOf(entryOf({}, done), '2027-05-01')).toStrictEqual([]);
		expect(keysOf(entryOf({ reportExpected: true }, seen), '2027-05-01')).toStrictEqual([]);
	});

	it('is never due for an execution that was added as a past one', () => {
		const entry = entryOf({ reportExpected: true }, done);

		expect(dueReminders(entry, new Set([DATE_ID]), '2027-05-01')).toStrictEqual([]);
	});
});

describe('the reminder of missing weeks', () => {
	it.each([
		['2027-02-09', []],
		['2027-02-10', ['weeks 2027-01']],
		['2027-02-28', ['weeks 2027-01']],
		// January is over for the reminders, and February is not missing yet.
		['2027-03-09', []],
		['2027-03-10', ['weeks 2027-02']],
	])('on %s', (today, keys) => {
		expect(keysOf(weekly('2027-01-04'), today)).toStrictEqual(keys);
	});

	it('counts a week to the month of its Sunday, over the turn of the year too', () => {
		// 28 December to 3 January.
		const from = '2026-12-28';
		const others = ['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25'];

		expect(keysOf(weekly(from), '2027-01-10')).toStrictEqual([]);
		expect(keysOf(weekly(from, others), '2027-02-10')).toStrictEqual(['weeks 2027-01']);
		expect(keysOf(weekly(from, [from, ...others]), '2027-02-10')).toStrictEqual([]);
		expect(keysOf(weekly('2026-12-21'), '2027-01-10')).toStrictEqual(['weeks 2026-12']);
	});

	it('is not due for an ended entry', () => {
		expect(keysOf({ ...weekly('2027-01-04'), endedAt: ENDED }, '2027-02-10')).toStrictEqual([]);
	});
});

describe(reminderRecipients, () => {
	const erika = { active: true, id: 'erika', name: 'Erika Beispiel' };
	const max = { active: true, id: 'max', name: 'Max Muster' };

	it('tells the responsible people who are active, else the whole board', () => {
		const board = ['erika', 'otto'];

		expect(reminderRecipients({ responsible: [erika, max] }, board)).toStrictEqual(['erika']);
		expect(reminderRecipients({ responsible: [max] }, board)).toStrictEqual(board);
		expect(reminderRecipients({ responsible: [] }, board)).toStrictEqual(board);
	});
});
