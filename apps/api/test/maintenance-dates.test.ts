/* oxlint-disable typescript/prefer-readonly-parameter-types -- answers and rows are mutable types */
import { randomUUID } from 'node:crypto';

import {
	type Execution,
	type MaintenanceDate,
	type MaintenanceDetail,
	type Outage,
	type Role,
	DATE_STATES,
} from '@wegweiser/shared';
import { asc, eq, sql } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { maintenanceDates, maintenanceEvents } from '#/db/schema';
import { asOwner, failureOf } from '#test/db-roles';
import { captureLogs } from '#test/logs';
import {
	type Changes,
	type NewDate,
	type Setup,
	MAINTENANCE,
	NOW,
	change,
	create,
	datesOf,
	read,
	send,
	setOpenDate,
	startMaintenance,
} from '#test/maintenance';
import type { TestApp } from '#test/test-app';
import { type Route, answerOf, signedIn, write, writeRequest } from '#test/users';

const EVIL_ORIGIN = 'https://evil.example';

const UNAUTHENTICATED = { body: { error: 'unauthenticated' }, status: 401 };
const FORBIDDEN = { body: { error: 'forbidden' }, status: 403 };
const NOT_FOUND = { body: { error: 'not_found' }, status: 404 };
const INVALID = { body: { error: 'invalid_request' }, status: 400 };
const CHANGED = { body: { error: 'maintenance_changed' }, status: 409 };
const CLOSED = { body: { error: 'maintenance_date_closed' }, status: 409 };
const NOT_REVERSIBLE = { body: { error: 'maintenance_not_reversible' }, status: 409 };

/** In the middle of October: March is late, June and September have passed. */
const OCTOBER = '2027-10-15T09:00:00.000Z';
const APRIL = '2027-04-10T09:00:00.000Z';

const EXECUTION = {
	doneOn: '2027-01-08',
	note: null,
	participants: null,
	reportSeen: false,
	result: 'no_findings',
} satisfies Execution;

const OUTAGE = {
	from: { date: '2027-03-20', time: '08:00' },
	text: 'Aufzug 1 steht still',
	until: { date: '2027-03-21', time: null },
} satisfies Outage;

const APPOINTMENT = { date: '2027-03-20', time: '09:30' };

type State = MaintenanceDate['state'];
/** The last part of a route of a date, and its body. */
type Edit = [string, object];

/** The columns that turn the open date into one of that state. */
const COLUMNS_OF_STATE = {
	done: { closedAt: NOW, doneOn: '2027-01-08', result: 'no_findings', state: 'done' },
	dropped: { closedAt: NOW, dropReason: 'Beispiel', state: 'dropped' },
	not_done: { closedAt: NOW, state: 'not_done' },
	open: { state: 'open' },
} satisfies Record<State, Partial<NewDate>>;

interface DateRoute {
	readonly body: object;
	readonly route: Route;
	/** The states of a date it is made for. */
	readonly states: readonly State[];
}

/**
 * @param id - A date.
 * @param revision - The revision of its entry.
 * @returns Every route of a date, with a valid body.
 */
function dateRoutes(id: string, revision = 1): DateRoute[] {
	const path = `/dates/${id}`;
	const next = '2027-06-30';
	const open: State[] = ['open'];
	const openOrDone: State[] = ['open', 'done'];
	return [
		{ body: { due: '2027-04-15', revision }, route: ['put', `${path}/due`], states: open },
		{
			body: { appointment: APPOINTMENT, revision },
			route: ['put', `${path}/appointment`],
			states: open,
		},
		{ body: { outage: OUTAGE, revision }, route: ['put', `${path}/outage`], states: openOrDone },
		{ body: { on: null, revision }, route: ['put', `${path}/announced`], states: openOrDone },
		{ body: { ...EXECUTION, next, revision }, route: ['post', `${path}/done`], states: open },
		{
			body: { next, reason: 'Beispiel', revision },
			route: ['post', `${path}/drop`],
			states: open,
		},
		{ body: { ...EXECUTION, revision }, route: ['put', `${path}/record`], states: ['done'] },
		{ body: { revision, seen: true }, route: ['put', `${path}/report`], states: ['done'] },
		{ body: { revision }, route: ['post', `${path}/reopen`], states: ['done', 'dropped'] },
	];
}

/** Every route in every state, and its answer. */
const STATE_CASES = DATE_STATES.flatMap((state) =>
	dateRoutes('').map(({ route, states }, index) => {
		const action = route[1].split('/').at(-1);
		// No closing of this date was recorded, so there is none to take back.
		const fitting = action === 'reopen' ? NOT_REVERSIBLE : { status: 200 };
		return { action, answer: states.includes(state) ? fitting : CLOSED, index, state };
	}),
);

/**
 * @param entryId - An entry.
 * @param revision - Its revision.
 * @returns The route for an execution from before.
 */
function pastRoute(entryId: string, revision = 1): Pick<DateRoute, 'body' | 'route'> {
	return { body: { ...EXECUTION, revision }, route: ['post', `/${entryId}/past`] };
}

/**
 * @param setup - The app.
 * @param changes - What differs from the quarterly inspection due on 31 March 2027.
 * @returns The new entry and its open date.
 */
async function createWithDate(
	setup: Setup,
	changes: Changes = {},
): Promise<{ dateId: string; id: string }> {
	const id = await create(setup, changes);
	const { dates } = await read(setup, id);
	return { dateId: dates[0].id, id };
}

/**
 * @param entry - An entry.
 * @param due - The due date of one of its dates.
 * @returns That date.
 * @throws {Error} When there is none.
 */
function dateOf(entry: Pick<MaintenanceDetail, 'dates'>, due: string): MaintenanceDate {
	const found = entry.dates.find((date) => date.due === due);
	if (found === undefined) throw new Error(`No date is due on ${due}`);
	return found;
}

/**
 * @param entry - An entry.
 * @returns The kinds of its history, newest first.
 */
function kindsOf(entry: Pick<MaintenanceDetail, 'history'>): string[] {
	return entry.history.map(({ kind }) => kind);
}

/**
 * The example of the spec: the quarterly inspection of March, done on 15 October.
 *
 * @param setup - The app.
 * @param changes - What differs in the request.
 * @returns The entry and the closed date.
 */
async function doneInOctober(
	setup: Setup,
	changes: object = {},
): Promise<{ dateId: string; entry: MaintenanceDetail; id: string }> {
	const { dateId, id } = await createWithDate(setup);
	setup.setTime(OCTOBER);
	const entry = await change(setup, ['post', `/dates/${dateId}/done`], {
		...EXECUTION,
		doneOn: '2027-10-15',
		next: '2027-12-31',
		revision: 1,
		...changes,
	});
	return { dateId, entry, id };
}

/**
 * @param dateId - A date.
 * @param entryId - Its entry.
 * @param revision - The revision of the entry.
 * @returns Every route of this file, with a valid body.
 */
function allRoutes(
	dateId: string,
	entryId: string,
	revision = 1,
): Pick<DateRoute, 'body' | 'route'>[] {
	return [...dateRoutes(dateId, revision), pastRoute(entryId, revision)];
}

describe('the dates of the maintenance api', () => {
	let app: TestApp | undefined;

	async function start(): Promise<Setup> {
		const setup = await startMaintenance();
		({ app } = setup);
		return setup;
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	describe('the state of a date', () => {
		it.each(STATE_CASES)('$state: $action answers $answer.status', async (stateCase) => {
			const { answer, index, state } = stateCase;
			const setup = await start();
			const { dateId, id } = await createWithDate(setup);
			await setOpenDate(setup, id, COLUMNS_OF_STATE[state]);
			const { body, route } = dateRoutes(dateId)[index];

			const res = await send(setup, route, body);

			expect(res).toMatchObject(answer);
		});
	});

	describe('planning', () => {
		it('moves the due date and keeps the original one and the rhythm', async () => {
			const setup = await start();
			const { dateId, id } = await createWithDate(setup);

			const entry = await change(setup, ['put', `/dates/${dateId}/due`], {
				due: '2027-04-15',
				revision: 1,
			});

			expect(entry).toMatchObject({
				dates: [{ due: '2027-04-15', originalDue: '2027-03-31', state: 'open' }],
				revision: 2,
				rhythmStart: '2027-03-31',
			});
			expect(entry.history[0]).toMatchObject({ date: '2027-04-15', fields: [], kind: 'due' });
			await expect(read(setup, id)).resolves.toStrictEqual(entry);
		});

		it('sets an appointment, with and without a time, and takes it away', async () => {
			const setup = await start();
			const { dateId } = await createWithDate(setup);
			const route: Route = ['put', `/dates/${dateId}/appointment`];
			const appointments = [APPOINTMENT, { date: '2027-03-22', time: null }, null];

			for (const [index, appointment] of appointments.entries()) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const entry = await change(setup, route, { appointment, revision: index + 1 });

				expect(entry.dates).toMatchObject([{ appointment, due: '2027-03-31' }]);
				expect(entry.history[0]).toMatchObject({ date: '2027-03-31', kind: 'appointment' });
			}
		});

		it('sets an outage and takes it away with everything of it', async () => {
			const setup = await start();
			const { dateId } = await createWithDate(setup);
			const route: Route = ['put', `/dates/${dateId}/outage`];

			const set = await change(setup, route, { outage: OUTAGE, revision: 1 });
			const removed = await change(setup, route, { outage: null, revision: 2 });

			expect(set.dates).toMatchObject([{ outage: OUTAGE }]);
			expect(removed.dates).toMatchObject([{ outage: null }]);
			expect(kindsOf(removed)).toStrictEqual(['outage', 'outage', 'created']);
		});

		it('records nothing when everything stays as it is', async () => {
			const setup = await start();
			const { dateId } = await createWithDate(setup);
			await change(setup, ['put', `/dates/${dateId}/appointment`], {
				appointment: APPOINTMENT,
				revision: 1,
			});
			await change(setup, ['put', `/dates/${dateId}/appointment`], {
				appointment: APPOINTMENT,
				revision: 2,
			});
			const entry = await change(setup, ['put', `/dates/${dateId}/due`], {
				due: '2027-03-31',
				revision: 3,
			});

			expect(entry.revision).toBe(4);
			expect(kindsOf(entry)).toStrictEqual(['appointment', 'created']);
		});

		it('refuses an outage that ends at a time without a day', async () => {
			const setup = await start();
			const { id } = await createWithDate(setup);

			await expect(
				failureOf(async () =>
					setOpenDate(setup, id, {
						outageFromDate: '2027-03-20',
						outageText: 'Aufzug 1 steht still',
						outageUntilTime: '10:00',
					}),
				),
			).resolves.toContain('maintenance_dates_outage_check');
		});
	});

	describe('announcing', () => {
		const ANNOUNCED = '2027-01-09';

		/**
		 * @param setup - The app.
		 * @param columns - The appointment and the outage of the date.
		 * @returns The announced date.
		 */
		async function announced(setup: Setup, columns: Partial<NewDate>): Promise<string> {
			const { dateId, id } = await createWithDate(setup, { announceDays: 7 });
			await setOpenDate(setup, id, columns);
			const entry = await change(setup, ['put', `/dates/${dateId}/announced`], {
				on: ANNOUNCED,
				revision: 1,
			});

			expect(entry.dates).toMatchObject([{ announcedOn: ANNOUNCED }]);
			expect(entry.announcementReset).toBeUndefined();

			return dateId;
		}

		const withAppointment = { appointmentDate: '2027-03-20', appointmentTime: '09:30' };
		const withOutage = {
			outageFromDate: '2027-03-20',
			outageFromTime: '08:00',
			outageText: 'Aufzug 1 steht still',
		};

		it('needs an outage or an appointment, and a day that has come', async () => {
			const setup = await start();
			const { dateId, id } = await createWithDate(setup);
			const route: Route = ['put', `/dates/${dateId}/announced`];

			expect(answerOf(await send(setup, route, { on: ANNOUNCED, revision: 1 }))).toStrictEqual(
				INVALID,
			);

			await setOpenDate(setup, id, withAppointment);

			expect(answerOf(await send(setup, route, { on: '2027-01-11', revision: 1 }))).toStrictEqual(
				INVALID,
			);

			const entry = await change(setup, route, { on: '2027-01-10', revision: 1 });

			expect(entry.dates).toMatchObject([{ announcedOn: '2027-01-10' }]);
		});

		it('takes the tick away by hand without a hint', async () => {
			const setup = await start();
			const dateId = await announced(setup, withOutage);

			const entry = await change(setup, ['put', `/dates/${dateId}/announced`], {
				on: null,
				revision: 2,
			});

			expect(entry.dates).toMatchObject([{ announcedOn: null }]);
			expect(entry.announcementReset).toBeUndefined();
			expect(kindsOf(entry)).toStrictEqual(['announced', 'announced', 'created']);
		});

		const otherDay = { date: '2027-03-21', time: '08:00' };
		const otherTime = { date: '2027-03-20', time: '11:00' };

		it.each<[string, Partial<NewDate>, Edit]>([
			['the outage', withOutage, ['outage', { outage: { ...OUTAGE, from: otherDay } }]],
			['the appointment alone', withAppointment, ['appointment', { appointment: otherDay }]],
			['away, with the appointment', withAppointment, ['appointment', { appointment: null }]],
			[
				'to the appointment, without the outage',
				{ ...withOutage, appointmentDate: '2027-03-19' },
				['outage', { outage: null }],
			],
			[
				'to an outage on another day than the appointment',
				withAppointment,
				['outage', { outage: { ...OUTAGE, from: otherDay } }],
			],
		])(
			'removes the tick and says so when the day moves: %s',
			async (_case, columns, [path, body]) => {
				const setup = await start();
				const dateId = await announced(setup, columns);

				const entry = await change(setup, ['put', `/dates/${dateId}/${path}`], {
					...body,
					revision: 2,
				});

				expect(entry.announcementReset).toBe(true);
				expect(entry.dates).toMatchObject([{ announcedOn: null }]);

				const later = await read(setup, entry.id);

				expect(later.announcementReset).toBeUndefined();
			},
		);

		it.each<[string, Partial<NewDate>, Edit]>([
			[
				'the time of the outage',
				withOutage,
				['outage', { outage: { ...OUTAGE, from: otherTime } }],
			],
			['the time of the appointment', withAppointment, ['appointment', { appointment: otherTime }]],
			[
				'an appointment beside an outage',
				{ ...withOutage, ...withAppointment },
				['appointment', { appointment: otherDay }],
			],
			['an outage on the day of the appointment', withAppointment, ['outage', { outage: OUTAGE }]],
			['the due date', withOutage, ['due', { due: '2027-04-15' }]],
		])('keeps the tick when only this changes: %s', async (_case, columns, [path, body]) => {
			const setup = await start();
			const dateId = await announced(setup, columns);

			const entry = await change(setup, ['put', `/dates/${dateId}/${path}`], {
				...body,
				revision: 2,
			});

			expect(entry.announcementReset).toBeUndefined();
			expect(entry.dates).toMatchObject([{ announcedOn: ANNOUNCED }]);
		});

		it('gives no hint when nobody had announced it', async () => {
			const setup = await start();
			const { dateId } = await createWithDate(setup);

			const entry = await change(setup, ['put', `/dates/${dateId}/outage`], {
				outage: OUTAGE,
				revision: 1,
			});

			expect(entry.announcementReset).toBeUndefined();
		});
	});

	describe('recording an execution', () => {
		it('closes the date with everything a person entered, and opens the next one', async () => {
			const setup = await start();
			const { dateId, id } = await createWithDate(setup);

			const entry = await change(setup, ['post', `/dates/${dateId}/done`], {
				doneOn: '2027-01-08',
				next: '2027-06-30',
				note: 'Geländer locker',
				participants: 'Erika Beispiel, Paula Probe',
				reportSeen: true,
				result: 'defect',
				revision: 1,
			});

			expect(datesOf(entry)).toStrictEqual([
				['open', '2027-06-30'],
				['done', '2027-03-31'],
			]);
			expect(entry.dates[1]).toMatchObject({
				doneOn: '2027-01-08',
				id: dateId,
				note: 'Geländer locker',
				participants: 'Erika Beispiel, Paula Probe',
				reportSeenAt: NOW.toISOString(),
				result: 'defect',
			});
			expect(entry).toMatchObject({
				endedAt: null,
				reopenableDateId: dateId,
				revision: 2,
				rhythmStart: '2027-03-31',
			});
			expect(entry.history[0]).toMatchObject({ date: '2027-03-31', fields: [], kind: 'done' });
			await expect(read(setup, id)).resolves.toStrictEqual(entry);
		});

		it('logs the passed dates of a quarterly inspection as not done', async () => {
			const setup = await start();
			const { dateId, entry } = await doneInOctober(setup);

			expect(datesOf(entry)).toStrictEqual([
				['open', '2027-12-31'],
				['not_done', '2027-09-30'],
				['not_done', '2027-06-30'],
				['done', '2027-03-31'],
			]);

			const rows = await setup.db
				.select({
					closedAt: maintenanceDates.closedAt,
					closedBy: maintenanceDates.closedBy,
					createdBy: maintenanceDates.createdByDateId,
				})
				.from(maintenanceDates)
				.orderBy(asc(maintenanceDates.due));
			const closed = { closedAt: new Date(OCTOBER), closedBy: setup.board.id };

			expect(rows).toStrictEqual([
				{ ...closed, createdBy: null },
				{ ...closed, createdBy: dateId },
				{ ...closed, createdBy: dateId },
				{ closedAt: null, closedBy: null, createdBy: dateId },
			]);
		});

		it('starts the rhythm at a next date the person chose', async () => {
			const setup = await start();
			const { entry } = await doneInOctober(setup, { next: '2027-11-15' });

			expect(entry.rhythmStart).toBe('2027-11-15');
			expect(datesOf(entry).slice(0, 2)).toStrictEqual([
				['open', '2027-11-15'],
				['not_done', '2027-09-30'],
			]);

			setup.setTime('2028-02-20T09:00:00.000Z');
			const later = await change(setup, ['post', `/dates/${entry.dates[0].id}/done`], {
				...EXECUTION,
				doneOn: '2028-02-20',
				next: '2028-05-15',
				revision: 2,
			});

			expect(later.rhythmStart).toBe('2027-11-15');
			expect(datesOf(later).slice(0, 3)).toStrictEqual([
				['open', '2028-05-15'],
				['not_done', '2028-02-15'],
				['done', '2027-11-15'],
			]);
		});

		it('keeps the end of the month when the suggestion is taken', async () => {
			const setup = await start();
			const { dateId } = await createWithDate(setup, {
				due: '2027-01-31',
				interval: { count: 1, unit: 'month' },
			});
			const first = await change(setup, ['post', `/dates/${dateId}/done`], {
				...EXECUTION,
				next: '2027-02-28',
				revision: 1,
			});
			const second = await change(setup, ['post', `/dates/${first.dates[0].id}/done`], {
				...EXECUTION,
				next: '2027-03-31',
				revision: 2,
			});

			expect(second.rhythmStart).toBe('2027-01-31');
		});

		it.each([
			['none for an entry that is repeated', { next: null }],
			['one on the day it was done', { next: '2027-10-15' }],
			['one that has passed', { next: '2027-09-30' }],
			['one on the due date, done early', { doneOn: '2027-03-01', next: '2027-03-31' }],
		])('refuses this next date: %s', async (_case, changes) => {
			const setup = await start();
			const { dateId, id } = await createWithDate(setup);
			setup.setTime(OCTOBER);
			const before = await read(setup, id);

			const res = await send(setup, ['post', `/dates/${dateId}/done`], {
				...EXECUTION,
				doneOn: '2027-10-15',
				revision: 1,
				...changes,
			});

			expect(answerOf(res)).toStrictEqual(INVALID);
			await expect(read(setup, id)).resolves.toStrictEqual(before);
		});

		it('ends an entry without repetition and takes no next date for it', async () => {
			const setup = await start();
			const { dateId } = await createWithDate(setup, { interval: { unit: 'once' } });
			const route: Route = ['post', `/dates/${dateId}/done`];

			const refused = await send(setup, route, { ...EXECUTION, next: '2027-06-30', revision: 1 });
			const entry = await change(setup, route, { ...EXECUTION, next: null, revision: 1 });

			expect(answerOf(refused)).toStrictEqual(INVALID);
			expect(entry).toMatchObject({ endedAt: NOW.toISOString(), reopenableDateId: dateId });
			expect(datesOf(entry)).toStrictEqual([['done', '2027-03-31']]);
			expect(kindsOf(entry)).toStrictEqual(['done', 'created']);
		});

		it('takes today in Berlin for a day that has come, but not tomorrow', async () => {
			const setup = await start();
			const { dateId, id } = await createWithDate(setup);
			// Half past midnight on 1 April in Berlin.
			setup.setTime('2027-03-31T22:30:00.000Z');
			const done: Route = ['post', `/dates/${dateId}/done`];
			const body = { ...EXECUTION, next: '2027-06-30', revision: 1 };

			const tomorrow = { doneOn: '2027-04-02' };
			const refused = [
				await send(setup, done, { ...body, ...tomorrow }),
				await send(setup, ['post', `/${id}/past`], { ...EXECUTION, ...tomorrow, revision: 1 }),
			];

			expect(refused.map((res) => answerOf(res))).toStrictEqual([INVALID, INVALID]);

			const entry = await change(setup, done, { ...body, doneOn: '2027-04-01' });

			expect(entry.dates[1]).toMatchObject({ doneOn: '2027-04-01', state: 'done' });

			const corrected = await send(setup, ['put', `/dates/${dateId}/record`], {
				...EXECUTION,
				...tomorrow,
				revision: 2,
			});

			expect(answerOf(corrected)).toStrictEqual(INVALID);
		});

		// PGlite runs the two transactions one after the other: this proves the revision check, not the lock.
		it('lets only one of two people record it, and leaves one open date', async () => {
			const setup = await start();
			const { dateId, id } = await createWithDate(setup);
			const body = { ...EXECUTION, next: '2027-06-30', revision: 1 };

			const answers = await Promise.all(
				[body, body].map(async (sent) => send(setup, ['post', `/dates/${dateId}/done`], sent)),
			);
			const refused = answers.filter((res) => res.status !== 200);
			const entry = await read(setup, id);

			expect(refused.map((res) => answerOf(res))).toStrictEqual([CHANGED]);
			expect(datesOf(entry)).toStrictEqual([
				['open', '2027-06-30'],
				['done', '2027-03-31'],
			]);
		});
	});

	describe('dropping', () => {
		it('closes the date today with its reason, and logs the passed ones', async () => {
			const setup = await start();
			const { dateId } = await createWithDate(setup);
			setup.setTime('2027-06-30T09:00:00.000Z');

			const entry = await change(setup, ['post', `/dates/${dateId}/drop`], {
				next: '2027-09-30',
				reason: ' Aufzug stillgelegt ',
				revision: 1,
			});

			expect(datesOf(entry)).toStrictEqual([
				['open', '2027-09-30'],
				['not_done', '2027-06-30'],
				['dropped', '2027-03-31'],
			]);
			expect(entry.dates[2]).toMatchObject({
				doneOn: null,
				dropReason: 'Aufzug stillgelegt',
				result: null,
			});
			expect(entry.history[0]).toMatchObject({ date: '2027-03-31', kind: 'dropped' });
			expect(entry.reopenableDateId).toBe(dateId);
		});

		it('takes only a next date after today', async () => {
			const setup = await start();
			const { dateId } = await createWithDate(setup);
			setup.setTime(APRIL);

			const res = await send(setup, ['post', `/dates/${dateId}/drop`], {
				next: '2027-04-10',
				reason: 'Beispiel',
				revision: 1,
			});

			expect(answerOf(res)).toStrictEqual(INVALID);
		});

		it('ends an entry without repetition', async () => {
			const setup = await start();
			const { dateId } = await createWithDate(setup, { interval: { unit: 'once' } });

			const entry = await change(setup, ['post', `/dates/${dateId}/drop`], {
				next: null,
				reason: 'Beispiel',
				revision: 1,
			});

			expect(entry.endedAt).toBe(NOW.toISOString());
			expect(datesOf(entry)).toStrictEqual([['dropped', '2027-03-31']]);
		});
	});

	describe('correcting', () => {
		it('changes the record, names the fields, and leaves the next date alone', async () => {
			const setup = await start();
			const { dateId } = await doneInOctober(setup);

			const entry = await change(setup, ['put', `/dates/${dateId}/record`], {
				doneOn: '2027-04-02',
				note: 'Geländer locker',
				participants: 'Erika Beispiel',
				reportSeen: true,
				result: 'defect',
				revision: 2,
			});

			expect(datesOf(entry)).toStrictEqual([
				['open', '2027-12-31'],
				['not_done', '2027-09-30'],
				['not_done', '2027-06-30'],
				['done', '2027-03-31'],
			]);
			expect(dateOf(entry, '2027-03-31')).toMatchObject({
				doneOn: '2027-04-02',
				note: 'Geländer locker',
				participants: 'Erika Beispiel',
				reportSeenAt: new Date(OCTOBER).toISOString(),
				result: 'defect',
			});

			const [{ date, fields, kind }] = entry.history;

			expect([kind, date]).toStrictEqual(['record', '2027-03-31']);
			expect(fields.toSorted()).toStrictEqual([
				'doneOn',
				'note',
				'participants',
				'reportSeen',
				'result',
			]);
		});

		it('keeps when the report was first seen, as long as it stays seen', async () => {
			const setup = await start();
			const { dateId } = await doneInOctober(setup);
			const report: Route = ['put', `/dates/${dateId}/report`];
			const execution = { ...EXECUTION, doneOn: '2027-10-15' };
			const seenAt = async (route: Route, body: object): Promise<string | null> => {
				const entry = await change(setup, route, body);
				return dateOf(entry, '2027-03-31').reportSeenAt;
			};
			const [first, second] = ['2027-10-20T09:00:00.000Z', '2027-10-25T09:00:00.000Z'];

			setup.setTime(first);

			await expect(seenAt(report, { revision: 2, seen: true })).resolves.toBe(first);

			setup.setTime(second);

			await expect(seenAt(report, { revision: 3, seen: true })).resolves.toBe(first);
			await expect(
				seenAt(['put', `/dates/${dateId}/record`], { ...execution, reportSeen: true, revision: 4 }),
			).resolves.toBe(first);
			await expect(seenAt(report, { revision: 5, seen: false })).resolves.toBeNull();
			await expect(seenAt(report, { revision: 6, seen: true })).resolves.toBe(second);
		});

		it('keeps who has seen the report', async () => {
			const setup = await start();
			const { dateId } = await doneInOctober(setup);
			const paula = await signedIn(setup.app, { name: 'Paula Probe', roles: ['board'] });
			const report: Route = ['put', `/dates/${dateId}/report`];

			await change(setup, report, { revision: 2, seen: true });
			await change({ ...setup, board: paula }, report, { revision: 3, seen: true });

			await expect(
				setup.db
					.select({ seenBy: maintenanceDates.reportSeenBy })
					.from(maintenanceDates)
					.where(eq(maintenanceDates.id, dateId)),
			).resolves.toStrictEqual([{ seenBy: setup.board.id }]);
		});

		it('is possible on an ended entry, with the report and a past execution', async () => {
			const setup = await start();
			const { dateId, id } = await createWithDate(setup, { interval: { unit: 'once' } });
			const { endedAt } = await change(setup, ['post', `/dates/${dateId}/done`], {
				...EXECUTION,
				next: null,
				revision: 1,
			});

			await change(setup, ['put', `/dates/${dateId}/record`], {
				...EXECUTION,
				result: 'defect',
				revision: 2,
			});
			await change(setup, ['put', `/dates/${dateId}/report`], { revision: 3, seen: true });
			await change(setup, ['put', `/dates/${dateId}/outage`], { outage: OUTAGE, revision: 4 });
			await change(setup, ['put', `/dates/${dateId}/announced`], { on: '2027-01-09', revision: 5 });
			const entry = await change(setup, ['post', `/${id}/past`], {
				...EXECUTION,
				doneOn: '2026-01-08',
				revision: 6,
			});

			expect(entry).toMatchObject({ endedAt, reopenableDateId: dateId });
			expect(datesOf(entry)).toStrictEqual([
				['done', '2027-03-31'],
				['done', '2026-01-08'],
			]);
			expect(entry.dates[0]).toMatchObject({
				announcedOn: '2027-01-09',
				outage: OUTAGE,
				reportSeenAt: NOW.toISOString(),
				result: 'defect',
			});
		});
	});

	describe('a past execution', () => {
		it('is logged without touching the open date, due on the day it was done', async () => {
			const setup = await start();
			const { id } = await createWithDate(setup);

			const first = await change(setup, ['post', `/${id}/past`], {
				...EXECUTION,
				doneOn: '2019-05-06',
				note: 'Aus dem Ordner',
				reportSeen: true,
				revision: 1,
			});
			const entry = await change(setup, ['post', `/${id}/past`], {
				...EXECUTION,
				doneOn: '2020-05-06',
				due: '2020-03-31',
				revision: 2,
			});

			expect(entry).toMatchObject({ reopenableDateId: null, rhythmStart: '2027-03-31' });
			expect(entry.dates).toMatchObject([
				{ due: '2027-03-31', state: 'open' },
				{ doneOn: '2020-05-06', due: '2020-03-31', originalDue: '2020-03-31', state: 'done' },
				{
					doneOn: '2019-05-06',
					due: '2019-05-06',
					note: 'Aus dem Ordner',
					originalDue: '2019-05-06',
					reportSeenAt: NOW.toISOString(),
					state: 'done',
				},
			]);
			expect(first.history[0]).toMatchObject({ date: '2019-05-06', kind: 'past' });

			const events = await setup.db
				.select({ dateId: maintenanceEvents.dateId })
				.from(maintenanceEvents)
				.where(eq(maintenanceEvents.kind, 'past'))
				.orderBy(asc(maintenanceEvents.id));

			expect(events).toStrictEqual([
				{ dateId: dateOf(entry, '2019-05-06').id },
				{ dateId: dateOf(entry, '2020-03-31').id },
			]);
		});

		it('cannot be taken back', async () => {
			const setup = await start();
			const { id } = await createWithDate(setup);
			const { dates } = await change(setup, ['post', `/${id}/past`], {
				...EXECUTION,
				revision: 1,
			});

			const res = await send(setup, ['post', `/dates/${dates[1].id}/reopen`], { revision: 2 });

			expect(answerOf(res)).toStrictEqual(NOT_REVERSIBLE);
		});
	});

	describe('taking a closing back', () => {
		it('restores the date with its plans, and removes the dates the closing made', async () => {
			const setup = await start();
			const { dateId, id } = await createWithDate(setup);
			await change(setup, ['put', `/dates/${dateId}/due`], { due: '2027-04-15', revision: 1 });
			await change(setup, ['put', `/dates/${dateId}/appointment`], {
				appointment: APPOINTMENT,
				revision: 2,
			});
			await change(setup, ['put', `/dates/${dateId}/outage`], { outage: OUTAGE, revision: 3 });
			const before = await change(setup, ['put', `/dates/${dateId}/announced`], {
				on: '2027-01-09',
				revision: 4,
			});
			setup.setTime(OCTOBER);
			await change(setup, ['post', `/dates/${dateId}/done`], {
				doneOn: '2027-10-15',
				next: '2027-11-15',
				note: 'Falscher Eintrag',
				participants: 'Erika Beispiel',
				reportSeen: true,
				result: 'defect',
				revision: 5,
			});

			const entry = await change(setup, ['post', `/dates/${dateId}/reopen`], { revision: 6 });

			expect(entry.dates).toStrictEqual(before.dates);
			expect(entry).toMatchObject({
				endedAt: null,
				reopenableDateId: null,
				revision: 7,
				rhythmStart: '2027-03-31',
			});
			expect(entry.history[0]).toMatchObject({ date: '2027-04-15', kind: 'reopened' });
			expect(kindsOf(entry).slice(0, 2)).toStrictEqual(['reopened', 'done']);

			const rows = await setup.db
				.select()
				.from(maintenanceDates)
				.where(eq(maintenanceDates.entryId, id));

			expect(rows).toMatchObject([{ closedAt: null, closedBy: null, reportSeenBy: null }]);
		});

		it('takes a dropped date back', async () => {
			const setup = await start();
			const { dateId } = await createWithDate(setup);
			await change(setup, ['post', `/dates/${dateId}/drop`], {
				next: '2027-06-30',
				reason: 'Beispiel',
				revision: 1,
			});

			const entry = await change(setup, ['post', `/dates/${dateId}/reopen`], { revision: 2 });

			expect(entry.dates).toMatchObject([{ dropReason: null, id: dateId, state: 'open' }]);
		});

		it('takes back the end of an entry without repetition', async () => {
			const setup = await start();
			const { dateId } = await createWithDate(setup, { interval: { unit: 'once' } });
			await change(setup, ['post', `/dates/${dateId}/done`], {
				...EXECUTION,
				next: null,
				revision: 1,
			});

			const entry = await change(setup, ['post', `/dates/${dateId}/reopen`], { revision: 2 });

			expect(entry).toMatchObject({ endedAt: null, reopenableDateId: null });
			expect(datesOf(entry)).toStrictEqual([['open', '2027-03-31']]);
		});

		it('takes back one closing after the other, the latest first', async () => {
			const setup = await start();
			const { dateId } = await createWithDate(setup);
			const first = await change(setup, ['post', `/dates/${dateId}/done`], {
				...EXECUTION,
				next: '2027-05-15',
				revision: 1,
			});
			const secondId = first.dates[0].id;
			const second = await change(setup, ['post', `/dates/${secondId}/done`], {
				...EXECUTION,
				next: '2027-08-15',
				revision: 2,
			});

			expect(second.reopenableDateId).toBe(secondId);
			expect(
				answerOf(await send(setup, ['post', `/dates/${dateId}/reopen`], { revision: 3 })),
			).toStrictEqual(NOT_REVERSIBLE);

			const once = await change(setup, ['post', `/dates/${secondId}/reopen`], { revision: 3 });

			expect(once).toMatchObject({ reopenableDateId: dateId, rhythmStart: '2027-05-15' });

			const twice = await change(setup, ['post', `/dates/${dateId}/reopen`], { revision: 4 });

			expect(twice).toMatchObject({ reopenableDateId: null, rhythmStart: '2027-03-31' });
			expect(datesOf(twice)).toStrictEqual([['open', '2027-03-31']]);
		});

		it.each<[string, Edit, object]>([
			['an appointment', ['appointment', { appointment: APPOINTMENT }], { appointment: null }],
			['an outage', ['outage', { outage: OUTAGE }], { outage: null }],
			['another day', ['due', { due: '2028-01-15' }], { due: '2027-12-31' }],
		])('is refused while the open date has %s', async (_case, [path, body], undo) => {
			const setup = await start();
			const { dateId, entry } = await doneInOctober(setup);
			const route: Route = ['put', `/dates/${entry.dates[0].id}/${path}`];
			const planned = await change(setup, route, { ...body, revision: 2 });

			expect(planned.reopenableDateId).toBeNull();
			expect(
				answerOf(await send(setup, ['post', `/dates/${dateId}/reopen`], { revision: 3 })),
			).toStrictEqual(NOT_REVERSIBLE);

			const free = await change(setup, route, { ...undo, revision: 3 });

			expect(free.reopenableDateId).toBe(dateId);
		});

		// The clock stands still, so the entry ends at the very time the date was closed.
		it('is refused once the entry was ended by hand', async () => {
			const setup = await start();
			const { dateId, id } = await createWithDate(setup);
			await change(setup, ['post', `/dates/${dateId}/done`], {
				...EXECUTION,
				next: '2027-06-30',
				revision: 1,
			});

			const entry = await change(setup, ['post', `/${id}/end`], { revision: 2 });

			expect(entry.reopenableDateId).toBeNull();
			expect(
				answerOf(await send(setup, ['post', `/dates/${dateId}/reopen`], { revision: 3 })),
			).toStrictEqual(NOT_REVERSIBLE);
		});

		it('is refused once the entry was resumed, also when it has ended again', async () => {
			const setup = await start();
			const { dateId, id } = await createWithDate(setup, { interval: { unit: 'once' } });
			await change(setup, ['post', `/dates/${dateId}/done`], {
				...EXECUTION,
				next: null,
				revision: 1,
			});

			const resumed = await change(setup, ['post', `/${id}/resume`], {
				due: '2027-06-30',
				revision: 2,
			});
			const ended = await change(setup, ['post', `/${id}/end`], { revision: 3 });

			expect([resumed.reopenableDateId, ended.reopenableDateId]).toStrictEqual([null, null]);
			expect(
				answerOf(await send(setup, ['post', `/dates/${dateId}/reopen`], { revision: 4 })),
			).toStrictEqual(NOT_REVERSIBLE);
		});
	});

	describe('its protection', () => {
		it.each<[string, Role]>([
			['an admin', 'admin'],
			['the property management', 'property_management'],
			['the house staff', 'house_staff'],
		])('refuses %s without the role Beirat on every route', async (_case, role) => {
			const setup = await start();
			const { dateId, id } = await createWithDate(setup);
			const before = await read(setup, id);
			const other = { ...setup, board: await signedIn(setup.app, { roles: [role] }) };

			for (const { body, route } of allRoutes(dateId, id)) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await send(other, route, body))).toStrictEqual(FORBIDDEN);
			}

			await expect(read(setup, id)).resolves.toStrictEqual(before);
		});

		it('refuses a write without a session and from another origin', async () => {
			const setup = await start();
			const { dateId, id } = await createWithDate(setup);
			const before = await read(setup, id);

			for (const { body, route } of allRoutes(dateId, id)) {
				const [method, path] = route;
				const url = `${MAINTENANCE}${path}`;
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const anonymous = await writeRequest(setup.app, method, url).send(body);
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const foreign = await write(setup.app, setup.board.cookie, [method, url])
					.set('Origin', EVIL_ORIGIN)
					.send(body);

				expect(answerOf(anonymous)).toStrictEqual(UNAUTHENTICATED);
				expect(answerOf(foreign)).toStrictEqual(FORBIDDEN);
			}

			await expect(read(setup, id)).resolves.toStrictEqual(before);
		});

		it('refuses a malformed or unknown id, another revision and an unknown field', async () => {
			const setup = await start();
			const { dateId, id } = await createWithDate(setup);
			const before = await read(setup, id);
			const unknown = randomUUID();
			const cases = [
				{ answer: INVALID, extra: {}, routes: allRoutes('abc', 'abc', 2) },
				{ answer: NOT_FOUND, extra: {}, routes: allRoutes(unknown, unknown, 2) },
				{ answer: CHANGED, extra: {}, routes: allRoutes(dateId, id, 2) },
				{ answer: INVALID, extra: { extra: true }, routes: allRoutes(dateId, id, 2) },
			];

			for (const { answer, extra, routes } of cases) {
				for (const { body, route } of routes) {
					// oxlint-disable-next-line no-await-in-loop -- one after another
					expect(answerOf(await send(setup, route, { ...body, ...extra }))).toStrictEqual(answer);
				}
			}

			await expect(read(setup, id)).resolves.toStrictEqual(before);
		});

		it('refuses invalid input on every route', async () => {
			const setup = await start();
			const { dateId, id } = await createWithDate(setup);
			const before = await read(setup, id);
			const path = `/dates/${dateId}`;
			const next = '2027-06-30';
			const invalid: [Route, object][] = [
				[['put', `${path}/due`], { due: '2027-02-30' }],
				[['put', `${path}/appointment`], { appointment: { date: '2027-03-20', time: '25:00' } }],
				[['put', `${path}/outage`], { outage: { ...OUTAGE, text: ' ' } }],
				[['put', `${path}/announced`], { on: 'gestern' }],
				[['post', `${path}/done`], { ...EXECUTION, next, result: 'gut' }],
				[['post', `${path}/done`], EXECUTION],
				[['post', `${path}/drop`], { next, reason: ' ' }],
				[['post', `${path}/drop`], { next, reason: 'x'.repeat(501) }],
				[['put', `${path}/record`], { ...EXECUTION, next }],
				[['put', `${path}/report`], { seen: 'ja' }],
				[['post', `/${id}/past`], { ...EXECUTION, due: null }],
			];

			for (const [route, body] of invalid) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await send(setup, route, { ...body, revision: 1 }))).toStrictEqual(INVALID);
			}
			for (const { route } of allRoutes(dateId, id)) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await send(setup, route, {}))).toStrictEqual(INVALID);
			}

			await expect(read(setup, id)).resolves.toStrictEqual(before);
		});
	});

	describe('what a person wrote', () => {
		const execution = {
			...EXECUTION,
			note: 'Geheime Notiz',
			participants: 'Geheime Person',
		};
		const outage = { ...OUTAGE, text: 'Geheimer Ausfall' };

		it('is in no event', async () => {
			const setup = await start();
			const { dateId, id } = await createWithDate(setup);
			const path = `/dates/${dateId}`;
			const next = '2027-06-30';
			const steps: [Route, object][] = [
				[['put', `${path}/outage`], { outage }],
				[['post', `${path}/done`], { ...execution, next }],
				[['put', `${path}/record`], { ...execution, note: 'Geheim, neu' }],
				[['post', `${path}/reopen`], {}],
				[['post', `${path}/drop`], { next, reason: 'Geheimer Grund' }],
				[['post', `/${id}/past`], execution],
			];

			for (const [index, [route, body]] of steps.entries()) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				await change(setup, route, { ...body, revision: index + 1 });
			}

			const events = await setup.db
				.select({ data: maintenanceEvents.data, kind: maintenanceEvents.kind })
				.from(maintenanceEvents)
				.orderBy(asc(maintenanceEvents.id));
			const due = '2027-03-31';

			expect(events).toStrictEqual([
				{ data: {}, kind: 'created' },
				{ data: { due }, kind: 'outage' },
				{ data: { due, rhythmStart: due }, kind: 'done' },
				{ data: { due, fields: ['note'] }, kind: 'record' },
				{ data: { due }, kind: 'reopened' },
				{ data: { due, rhythmStart: due }, kind: 'dropped' },
				{ data: { due: '2027-01-08' }, kind: 'past' },
			]);
		});

		it('is in no log and no answer of a failing write, which changes nothing', async () => {
			const setup = await start();
			const { dateId, id } = await createWithDate(setup);
			const before = await read(setup, id);
			await asOwner(setup.db, async () =>
				setup.db.execute(sql`revoke insert on maintenance_events from wegweiser_app`),
			);
			const logs = captureLogs();
			const next = '2027-06-30';
			const writes: [Route, object][] = [
				[['put', `/dates/${dateId}/outage`], { outage }],
				[['post', `/dates/${dateId}/done`], { ...execution, next }],
				[['post', `/dates/${dateId}/drop`], { next, reason: 'Geheimer Grund' }],
				[['post', `/${id}/past`], execution],
			];
			const answers: string[] = [];

			for (const [route, body] of writes) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const res = await send(setup, route, { ...body, revision: 1 });

				expect(res.status).toBe(500);

				answers.push(res.text);
			}

			const logged = logs();

			expect(logged).toContain('Unexpected error');
			expect(`${logged}${answers.join('')}`).not.toContain('Geheim');
			await expect(read(setup, id)).resolves.toStrictEqual(before);
		});
	});
});
