import { describe, expect, it } from 'vite-plus/test';

import {
	API_ERROR_CODES,
	API_PATHS,
	createMaintenanceSchema,
	doneMaintenanceSchema,
	dropMaintenanceSchema,
	executionSchema,
	maintenanceAnnouncedSchema,
	maintenanceAppointmentSchema,
	maintenanceDateSchema,
	maintenanceDetailSchema,
	maintenanceDueSchema,
	maintenanceInputSchema,
	maintenanceListResponseSchema,
	maintenanceOutageSchema,
	maintenancePeopleResponseSchema,
	maintenanceReportSchema,
	maintenanceRevisionSchema,
	outageSchema,
	pastMaintenanceSchema,
	recordMaintenanceSchema,
	resumeMaintenanceSchema,
	updateMaintenanceSchema,
} from '#/index';

const provider = '3b241101-e2bb-4255-8caf-4136c566a962';
const person = '9c858901-8a57-4791-81fe-4c455b099bc9';

const input = {
	announceDays: 7,
	interval: { count: 3, unit: 'month' },
	kind: 'maintenance',
	name: 'Wartung Aufzug 1',
	note: null,
	performer: 'provider',
	place: 'Aufzug 1',
	providerId: provider,
	reportExpected: true,
	responsibleIds: [person],
};

const execution = {
	doneOn: '2027-03-03',
	note: null,
	participants: null,
	reportSeen: false,
	result: 'no_findings',
};

const accepts = (changes: Readonly<object>): boolean =>
	maintenanceInputSchema.safeParse({ ...input, ...changes }).success;

describe('maintenance input schema', () => {
	it('takes a complete entry as typed', () => {
		expect(maintenanceInputSchema.parse(input)).toStrictEqual(input);
	});

	it.each([
		[{ unit: 'once' }, true],
		[{ count: 1, unit: 'week' }, true],
		[{ count: 0, unit: 'week' }, false],
		[{ count: 2, unit: 'week' }, true],
		[{ count: 1, unit: 'month' }, true],
		[{ count: 60, unit: 'year' }, true],
		[{ count: 61, unit: 'month' }, false],
		[{ count: 0, unit: 'year' }, false],
		[{ count: 1.5, unit: 'month' }, false],
		[{ count: 1, unit: 'once' }, false],
		[{ unit: 'month' }, false],
	])('takes the interval %j: %s', (interval, accepted) => {
		// A weekly entry expects no report and no outage.
		expect(accepts({ announceDays: null, interval, reportExpected: false })).toBe(accepted);
	});

	it('names a provider exactly when one carries it out', () => {
		expect(accepts({ providerId: null })).toBe(false);
		expect(accepts({ performer: 'house_staff' })).toBe(false);
		expect(accepts({ performer: 'house_staff', providerId: null })).toBe(true);
	});

	it.each([
		[{ name: 'a'.repeat(200) }, true],
		[{ name: 'a'.repeat(201) }, false],
		[{ name: ' ' }, false],
		[{ place: 'a'.repeat(100) }, true],
		[{ place: 'a'.repeat(101) }, false],
		[{ place: '' }, false],
		[{ announceDays: null }, true],
		[{ announceDays: 0 }, true],
		[{ announceDays: 90 }, true],
		[{ announceDays: 91 }, false],
		[{ announceDays: -1 }, false],
	])('limits the texts and the days to announce: %j', (changes, accepted) => {
		expect(accepts(changes)).toBe(accepted);
	});

	it('refuses a person twice, in whatever case', () => {
		expect(accepts({ responsibleIds: [person, person.toUpperCase()] })).toBe(false);
		expect(accepts({ responsibleIds: [] })).toBe(true);
	});

	it('takes the first date on creation and the revision on a change', () => {
		expect(createMaintenanceSchema.safeParse({ ...input, due: '2027-03-31' }).success).toBe(true);
		expect(createMaintenanceSchema.safeParse(input).success).toBe(false);
		expect(updateMaintenanceSchema.safeParse({ ...input, revision: 1 }).success).toBe(true);
		expect(updateMaintenanceSchema.safeParse(input).success).toBe(false);
	});

	it('holds the rule for the provider on creation and on a change', () => {
		expect(
			createMaintenanceSchema.safeParse({ ...input, due: '2027-03-31', providerId: null }).success,
		).toBe(false);
		expect(
			updateMaintenanceSchema.safeParse({ ...input, providerId: null, revision: 1 }).success,
		).toBe(false);
	});
});

const moment = (date: string, time: string | null = null): object => ({ date, time });
const takesOutage = (changes: Readonly<object>): boolean =>
	outageSchema.safeParse({
		from: moment('2027-04-14'),
		text: 'Aufzug 1 steht',
		until: null,
		...changes,
	}).success;
const nine = moment('2027-04-14', '09:00');

describe('outage schema', () => {
	it.each([
		[{}, true],
		[{ until: moment('2027-04-13') }, false],
		[{ until: moment('2027-04-14') }, true],
		[{ from: nine, until: moment('2027-04-14', '08:59') }, false],
		[{ from: nine, until: nine }, true],
		[{ from: nine, until: moment('2027-04-14') }, true],
		[{ from: nine, until: moment('2027-04-15', '08:00') }, true],
	])('ends no sooner than it begins: %j', (changes, accepted) => {
		expect(takesOutage(changes)).toBe(accepted);
	});

	it.each(['9:00', '09:00:00', '24:00'])('takes times to the minute only, not %s', (time) => {
		expect(takesOutage({ from: moment('2027-04-14', time) })).toBe(false);
	});

	it('says what does not work', () => {
		expect(takesOutage({ text: ' ' })).toBe(false);
		expect(takesOutage({ text: 'a'.repeat(501) })).toBe(false);
	});
});

describe('request schemas of the dates', () => {
	it('records an execution', () => {
		expect(executionSchema.parse(execution)).toStrictEqual(execution);
		expect(executionSchema.parse({ ...execution, note: ' ', participants: '' })).toStrictEqual(
			execution,
		);
		expect(executionSchema.safeParse({ ...execution, note: 'a'.repeat(2001) }).success).toBe(false);
		expect(executionSchema.safeParse({ ...execution, participants: 'a'.repeat(501) }).success).toBe(
			false,
		);
		expect(executionSchema.safeParse({ ...execution, result: 'fine' }).success).toBe(false);
	});

	it('drops a date with a reason only', () => {
		const drop = { next: '2027-06-30', reason: 'Anlage stillgelegt', revision: 2 };

		expect(dropMaintenanceSchema.parse(drop)).toStrictEqual(drop);
		expect(dropMaintenanceSchema.safeParse({ ...drop, reason: '  ' }).success).toBe(false);
		expect(dropMaintenanceSchema.safeParse({ next: null, revision: 2 }).success).toBe(false);
		expect(dropMaintenanceSchema.safeParse({ ...drop, reason: 'a'.repeat(501) }).success).toBe(
			false,
		);
	});

	it.each([
		['due', maintenanceDueSchema, { due: '2027-04-30' }],
		['appointment', maintenanceAppointmentSchema, { appointment: null }],
		['outage', maintenanceOutageSchema, { outage: null }],
		['announced', maintenanceAnnouncedSchema, { on: '2027-04-01' }],
		['done', doneMaintenanceSchema, { ...execution, next: null }],
		['drop', dropMaintenanceSchema, { next: null, reason: 'Doppelt angelegt' }],
		['record', recordMaintenanceSchema, execution],
		['report', maintenanceReportSchema, { seen: true }],
		['reopen, end and delete', maintenanceRevisionSchema, {}],
		['resume', resumeMaintenanceSchema, { due: '2027-04-30' }],
		['past', pastMaintenanceSchema, execution],
	])('needs the revision: %s', (_route, schema, body) => {
		expect(schema.safeParse({ ...body, revision: 3 }).success).toBe(true);
		expect(schema.safeParse(body).success).toBe(false);
		expect(schema.safeParse({ ...body, revision: 0 }).success).toBe(false);
		expect(schema.safeParse({ ...body, extra: 1, revision: 3 }).success).toBe(false);
	});

	it('takes a due date of its own for a past execution', () => {
		const past = { ...execution, due: '2027-02-28', revision: 1 };

		expect(pastMaintenanceSchema.parse(past)).toStrictEqual(past);
	});
});

const date = {
	announcedOn: null,
	appointment: null,
	doneOn: '2027-03-03',
	dropReason: null,
	due: '2027-03-31',
	files: [],
	id: provider,
	note: null,
	originalDue: '2027-03-31',
	outage: null,
	participants: null,
	reportSeenAt: null,
	result: 'no_findings',
	state: 'done',
};

const entry = {
	announceDays: null,
	dates: [date],
	endedAt: null,
	id: provider,
	interval: { unit: 'once' },
	kind: 'own_check',
	name: 'Sichtprüfung Gelände',
	note: null,
	performer: 'provider',
	place: 'Gelände',
	provider: { archived: false, company: 'Beispielbau', id: provider },
	reportExpected: false,
	responsible: [{ active: true, id: person, name: 'Alex Beispiel' }],
	revision: 1,
	rhythmStart: '2027-03-31',
	weekly: null,
};

type Takes = (day: string) => boolean;
const enteredDays: [string, Takes][] = [
	['first due date', (day) => createMaintenanceSchema.safeParse({ ...input, due: day }).success],
	['moved due date', (day) => maintenanceDueSchema.safeParse({ due: day, revision: 1 }).success],
	[
		'due date on resuming',
		(day) => resumeMaintenanceSchema.safeParse({ due: day, revision: 1 }).success,
	],
	[
		'due date of a past execution',
		(day) => pastMaintenanceSchema.safeParse({ ...execution, due: day, revision: 1 }).success,
	],
	['day it was done', (day) => executionSchema.safeParse({ ...execution, doneOn: day }).success],
	[
		'next date after done',
		(day) => doneMaintenanceSchema.safeParse({ ...execution, next: day, revision: 1 }).success,
	],
	[
		'next date after a drop',
		(day) => dropMaintenanceSchema.safeParse({ next: day, reason: 'Doppelt', revision: 1 }).success,
	],
	[
		'day of the announcement',
		(day) => maintenanceAnnouncedSchema.safeParse({ on: day, revision: 1 }).success,
	],
	[
		'appointment',
		(day) =>
			maintenanceAppointmentSchema.safeParse({ appointment: moment(day), revision: 1 }).success,
	],
	['start of an outage', (day) => takesOutage({ from: moment(day) })],
	['end of an outage', (day) => takesOutage({ from: moment('2000-01-01'), until: moment(day) })],
];

describe.each(enteredDays)('the %s', (_name, takes) => {
	it.each([
		['2000-01-01', true],
		['2099-12-31', true],
		['1999-12-31', false],
		['2100-01-01', false],
		['0027-03-31', false],
		['9999-12-31', false],
	])('may be %s: %s', (day, accepted) => {
		expect(takes(day)).toBe(accepted);
	});
});

describe('maintenance responses', () => {
	it('lists entries with their dates', () => {
		expect(maintenanceListResponseSchema.parse({ entries: [entry] })).toStrictEqual({
			entries: [entry],
		});
	});

	it('reads what is stored whatever the write limits are', () => {
		const long = { ...date, note: 'a'.repeat(3000) };
		const stored = { ...entry, dates: [long], interval: { count: 1, unit: 'week' } };

		expect(maintenanceDateSchema.safeParse(long).success).toBe(true);
		expect(maintenanceListResponseSchema.safeParse({ entries: [stored] }).success).toBe(true);
	});

	it('reads days outside the limits of writing', () => {
		expect(maintenanceDateSchema.safeParse({ ...date, due: '1999-12-31' }).success).toBe(true);
	});

	it.each(['9:00', '09:00:00'])('answers times to the minute only, not %s', (time) => {
		const appointment = { date: '2027-03-01', time };

		expect(maintenanceDateSchema.safeParse({ ...date, appointment }).success).toBe(false);
	});

	it('shows an entry with its history, and that the announcement was reset', () => {
		const event = {
			actor: { active: true, id: person, name: 'Alex Beispiel' },
			date: '2027-03-31',
			fields: ['name', 'place'],
			id: '12',
			kind: 'updated',
			occurredAt: '2027-03-03T08:00:00.000Z',
		};
		const detail = {
			...entry,
			announcementReset: true,
			confirmationId: '4f6d3c52-6a0e-4a55-9d0c-2f7f8c1b7a01',
			confirmations: [
				{
					createdAt: '2027-03-03T08:00:00.000Z',
					createdBy: event.actor,
					files: [],
					id: '4f6d3c52-6a0e-4a55-9d0c-2f7f8c1b7a01',
				},
			],
			filesEnabled: true,
			history: [
				{
					...event,
					date: null,
					fields: [],
					id: '15',
					kind: 'weeks_confirmed',
					weeks: ['2027-02-22'],
				},
				{ ...event, fields: [], file: null, id: '14', kind: 'file_removed' },
				{ ...event, fields: [], file: 'Bericht.pdf', id: '13', kind: 'file_added' },
				event,
			],
			reopenableDateId: null,
		};

		expect(maintenanceDetailSchema.parse(detail)).toStrictEqual(detail);
	});

	it('names the people who can be responsible', () => {
		const answer = { people: [{ id: person, name: 'Alex Beispiel' }] };

		expect(maintenancePeopleResponseSchema.parse(answer)).toStrictEqual(answer);
	});
});

describe('maintenance paths and error codes', () => {
	it('are part of the API', () => {
		expect(API_PATHS.maintenance).toBe('/api/maintenance');
		expect(API_ERROR_CODES).toStrictEqual(
			expect.arrayContaining([
				'maintenance_changed',
				'maintenance_logged',
				'maintenance_rhythm_fixed',
				'maintenance_date_closed',
				'maintenance_not_reversible',
			]),
		);
	});
});
