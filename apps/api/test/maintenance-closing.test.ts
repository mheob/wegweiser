/* oxlint-disable typescript/prefer-readonly-parameter-types -- answers and rows are mutable types */
import type { MaintenanceDetail } from '@wegweiser/shared';
import { asc, eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { maintenanceDates, maintenanceEvents } from '#/db/schema';
import {
	type Changes,
	type Setup,
	change,
	datesOf,
	fieldsOf,
	NOW,
	read,
	send,
	startMaintenance,
} from '#test/maintenance';
import {
	type Edit,
	APPOINTMENT,
	APRIL,
	createWithDate,
	dateOf,
	doneInOctober,
	EXECUTION,
	kindsOf,
	OCTOBER,
	OUTAGE,
} from '#test/maintenance-dates';
import type { TestApp } from '#test/test-app';
import { type Route, answerOf, signedIn } from '#test/users';

const INVALID = { body: { error: 'invalid_request' }, status: 400 };
const CHANGED = { body: { error: 'maintenance_changed' }, status: 409 };
const NOT_REVERSIBLE = { body: { error: 'maintenance_not_reversible' }, status: 409 };

/**
 * March and June are done on time, then the entry is changed and June is taken back.
 *
 * @param setup - The app.
 * @param changes - What a person changes in the entry.
 * @returns The entry, at revision 5, and the date of June.
 */
async function reopenedAfterChange(
	setup: Setup,
	changes: Changes,
): Promise<{ dateId: string; entry: MaintenanceDetail }> {
	const { dateId: march, id } = await createWithDate(setup);
	setup.setTime('2027-06-30T09:00:00.000Z');
	const first = await change(setup, ['post', `/dates/${march}/done`], {
		...EXECUTION,
		doneOn: '2027-03-31',
		next: '2027-06-30',
		revision: 1,
	});
	const dateId = first.dates[0].id;
	await change(setup, ['post', `/dates/${dateId}/done`], {
		...EXECUTION,
		doneOn: '2027-06-30',
		next: '2027-09-30',
		revision: 2,
	});
	await change(setup, ['put', `/${id}`], { ...fieldsOf(changes), revision: 3 });
	const entry = await change(setup, ['post', `/dates/${dateId}/reopen`], { revision: 4 });
	return { dateId, entry };
}

describe('closing the dates of the maintenance api', () => {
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

		describe('after the entry was changed', () => {
			it('starts a new interval at the date that is open again', async () => {
				const setup = await start();
				const { dateId, entry } = await reopenedAfterChange(setup, {
					interval: { count: 1, unit: 'year' },
				});

				expect(entry.rhythmStart).toBe('2027-06-30');

				setup.setTime('2028-04-15T09:00:00.000Z');
				const closed = await change(setup, ['post', `/dates/${dateId}/done`], {
					...EXECUTION,
					doneOn: '2028-04-15',
					next: '2028-06-30',
					revision: 5,
				});

				expect(closed.rhythmStart).toBe('2027-06-30');
				expect(datesOf(closed)).toStrictEqual([
					['open', '2028-06-30'],
					['done', '2027-06-30'],
					['done', '2027-03-31'],
				]);
			});

			it('ends an entry that is no longer repeated when the date is closed again', async () => {
				const setup = await start();
				const { dateId, entry } = await reopenedAfterChange(setup, { interval: { unit: 'once' } });

				expect(entry).toMatchObject({ endedAt: null, rhythmStart: '2027-06-30' });

				const closed = await change(setup, ['post', `/dates/${dateId}/done`], {
					...EXECUTION,
					doneOn: '2027-06-30',
					next: null,
					revision: 5,
				});

				expect(closed).toMatchObject({
					endedAt: '2027-06-30T09:00:00.000Z',
					reopenableDateId: dateId,
				});
				expect(datesOf(closed)).toStrictEqual([
					['done', '2027-06-30'],
					['done', '2027-03-31'],
				]);
			});

			it('keeps the old start when the interval stayed', async () => {
				const setup = await start();
				const { entry } = await reopenedAfterChange(setup, { name: 'Neuer Name' });

				expect(entry.rhythmStart).toBe('2027-03-31');
			});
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
});
