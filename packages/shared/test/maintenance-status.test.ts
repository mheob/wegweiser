import { describe, expect, it } from 'vite-plus/test';

import { announceBy, attentionOf, type Attention, type MaintenanceInterval } from '#/index';

type Entry = Parameters<typeof attentionOf>[0];
type Date_ = Parameters<typeof attentionOf>[1][number];

const entry: Entry = {
	announceDays: null,
	endedAt: null,
	interval: { count: 1, unit: 'year' },
	performer: 'board',
	reportExpected: false,
};

const open: Date_ = {
	announcedOn: null,
	appointment: null,
	doneOn: null,
	due: '2027-06-30',
	id: 'open',
	outage: null,
	reportSeenAt: null,
	state: 'open',
};

const outage = {
	from: { date: '2027-04-14', time: null },
	text: 'Aufzug steht',
	until: null,
};

const kindsOn = (
	today: string,
	changes: Readonly<Partial<Entry>> = {},
	date: Readonly<Partial<Date_>> = {},
): Attention[] =>
	attentionOf({ ...entry, ...changes }, [{ ...open, ...date }], today).map(({ kind }) => kind);

describe('overdue', () => {
	it('starts the day after the due date', () => {
		expect(kindsOn('2027-06-29')).toStrictEqual([]);
		expect(kindsOn('2027-06-30')).toStrictEqual([]);
		expect(kindsOn('2027-07-01')).toStrictEqual(['overdue']);
	});

	it.each(['done', 'dropped', 'not_done'] as const)('leaves a %s date alone', (state) => {
		expect(kindsOn('2027-07-01', {}, { state })).toStrictEqual([]);
	});

	it('names the date and the day it was due', () => {
		expect(attentionOf(entry, [open], '2027-07-01')).toStrictEqual([
			{ dateId: 'open', kind: 'overdue', on: '2027-06-30' },
		]);
	});
});

describe(announceBy, () => {
	it('counts back from the start of the outage', () => {
		expect(announceBy({ appointment: null, outage }, 7)).toBe('2027-04-07');
	});

	it('prefers the outage to the appointment', () => {
		const appointment = { date: '2027-04-01', time: '09:00' };

		expect(announceBy({ appointment, outage }, 7)).toBe('2027-04-07');
		expect(announceBy({ appointment, outage: null }, 7)).toBe('2027-03-25');
	});

	it('has no day without a start or an expected outage', () => {
		expect(announceBy({ appointment: null, outage: null }, 7)).toBeNull();
		expect(announceBy({ appointment: null, outage }, null)).toBeNull();
	});
});

// The last day to announce is 7 April, so it asks from 24 March on.
const announcing = (today: string, date: Readonly<Partial<Date_>>): Attention[] =>
	kindsOn(today, { announceDays: 7 }, date);

describe('announce', () => {
	it('asks from 14 days before the last day', () => {
		expect(announcing('2027-03-23', { outage })).toStrictEqual([]);
		expect(announcing('2027-03-24', { outage })).toStrictEqual(['announce']);
		expect(announcing('2027-03-25', { outage })).toStrictEqual(['announce']);
	});

	it('asks until the outage has begun', () => {
		expect(announcing('2027-04-13', { outage })).toStrictEqual(['announce']);
		expect(announcing('2027-04-14', { outage })).toStrictEqual(['announce']);
		expect(announcing('2027-04-15', { outage })).toStrictEqual([]);
	});

	it('is quiet once announced', () => {
		expect(announcing('2027-04-01', { announcedOn: '2027-03-30', outage })).toStrictEqual([]);
	});

	it('goes by the appointment without an outage', () => {
		const appointment = { date: '2027-04-14', time: null };

		expect(
			attentionOf({ ...entry, announceDays: 7 }, [{ ...open, appointment }], '2027-03-24'),
		).toStrictEqual([{ dateId: 'open', kind: 'announce', on: '2027-04-07' }]);
	});

	it('never asks without an expected outage', () => {
		expect(kindsOn('2027-04-10', { announceDays: null }, { outage })).toStrictEqual([]);
	});

	it('looks at the open date only', () => {
		expect(announcing('2027-04-01', { outage, state: 'done' })).toStrictEqual([]);
	});
});

describe('appointment missing', () => {
	// Due on 30 June, so it asks from 31 May on.
	const provider = { performer: 'provider' } as const;

	it('asks from 30 days before the due date', () => {
		expect(kindsOn('2027-05-30', provider)).toStrictEqual([]);
		expect(kindsOn('2027-05-31', provider)).toStrictEqual(['appointment_missing']);
		expect(kindsOn('2027-06-01', provider)).toStrictEqual(['appointment_missing']);
	});

	it('is quiet with an appointment', () => {
		const appointment = { date: '2027-06-20', time: null };

		expect(kindsOn('2027-06-01', provider, { appointment })).toStrictEqual([]);
	});

	it.each<[Entry['performer'], Attention[]]>([
		['property_management', ['appointment_missing']],
		['house_staff', []],
		['lift_attendants', []],
		['board', []],
	])('asks for %s: %j', (performer, asked) => {
		expect(kindsOn('2027-06-01', { performer })).toStrictEqual(asked);
	});

	it.each<[MaintenanceInterval, Attention[]]>([
		[{ unit: 'once' }, ['appointment_missing']],
		[{ count: 2, unit: 'month' }, []],
		[{ count: 3, unit: 'month' }, ['appointment_missing']],
		[{ count: 12, unit: 'week' }, []],
		[{ count: 13, unit: 'week' }, ['appointment_missing']],
		[{ count: 1, unit: 'year' }, ['appointment_missing']],
	])('asks for the interval %j: %j', (interval, asked) => {
		expect(kindsOn('2027-06-01', { ...provider, interval })).toStrictEqual(asked);
	});
});

describe('report missing', () => {
	const done = { doneOn: '2027-03-03', state: 'done' } as const;
	const expected = { reportExpected: true };

	it('asks from the day it is done until the report is seen', () => {
		expect(
			attentionOf({ ...entry, ...expected }, [{ ...open, ...done }], '2027-03-03'),
		).toStrictEqual([{ dateId: 'open', kind: 'report_missing', on: '2027-03-03' }]);
		expect(
			kindsOn('2027-03-04', expected, { ...done, reportSeenAt: '2027-03-04T08:00:00.000Z' }),
		).toStrictEqual([]);
		expect(kindsOn('2027-03-04', {}, done)).toStrictEqual([]);
	});

	it('is all an ended entry still asks for', () => {
		const ended = {
			announceDays: 7,
			endedAt: '2027-03-01T08:00:00.000Z',
			performer: 'provider',
			reportExpected: true,
		} as const;
		const dates = [
			{ ...open, id: 'left', outage },
			{ ...open, ...done, id: 'done' },
		];

		expect(attentionOf({ ...entry, ...ended }, dates, '2027-07-01')).toStrictEqual([
			{ dateId: 'done', kind: 'report_missing', on: '2027-03-03' },
		]);
	});
});
