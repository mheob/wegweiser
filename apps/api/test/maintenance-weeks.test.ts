/* oxlint-disable typescript/prefer-readonly-parameter-types -- answers and rows are mutable types */
import {
	type ListedMaintenance,
	maintenanceListResponseSchema,
	type MaintenanceDetail,
	type WeekPeriod,
} from '@wegweiser/shared';
import { eq, sql } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import {
	maintenanceConfirmations,
	maintenanceFiles,
	maintenanceWeekPeriods,
	maintenanceWeeks,
} from '#/db/schema';
import { failureOf } from '#test/db-roles';
import {
	type Changes,
	type Setup,
	BARE,
	change,
	create,
	datesOf,
	fieldsOf,
	get,
	read,
	send,
	startMaintenance,
} from '#test/maintenance';
import type { TestApp } from '#test/test-app';
import { answerOf } from '#test/users';

// The app's time is Sunday, 10 January 2027: the running week began on 4 January.

const RHYTHM_FIXED = { body: { error: 'maintenance_rhythm_fixed' }, status: 409 };
const INVALID = { body: { error: 'invalid_request' }, status: 400 };
const LOGGED = { body: { error: 'maintenance_logged' }, status: 409 };
const DONE = { body: {}, status: 204 };

type NewWeek = typeof maintenanceWeeks.$inferInsert;

const WEEKLY: Changes = {
	due: '2026-11-04',
	interval: { count: 1, unit: 'week' },
	name: 'Sichtprüfung Treppenhaus',
	performer: 'house_staff',
};

async function createWeekly(setup: Setup, changes: Changes = {}): Promise<string> {
	return create(setup, { ...WEEKLY, ...changes });
}

async function periodsOf(setup: Setup, id: string): Promise<WeekPeriod[]> {
	const entry = await read(setup, id);
	return entry.weekly?.periods ?? [];
}

async function list(setup: Setup): Promise<ListedMaintenance[]> {
	const res = await get(setup);

	expect(res.status).toBe(200);

	return maintenanceListResponseSchema.parse(res.body).entries;
}

async function end(setup: Setup, id: string, revision: number): Promise<MaintenanceDetail> {
	return change(setup, ['post', `/${id}/end`], { revision });
}

// oxlint-disable-next-line max-params -- where, which, from when and the revision
async function resume(
	setup: Setup,
	id: string,
	due: string,
	revision: number,
): Promise<MaintenanceDetail> {
	return change(setup, ['post', `/${id}/resume`], { due, revision });
}

/**
 * Stores a confirmed and a dropped week past the routes.
 *
 * @param setup - The app.
 * @param entryId - The entry.
 * @returns The id of the confirmation.
 */
async function addMarks(setup: Setup, entryId: string): Promise<string> {
	const [{ id }] = await setup.db
		.insert(maintenanceConfirmations)
		.values({ createdBy: setup.board.id, entryId })
		.returning({ id: maintenanceConfirmations.id });
	await setup.db.insert(maintenanceWeeks).values([
		{
			confirmationId: id,
			entryId,
			markedBy: setup.board.id,
			result: 'no_findings',
			state: 'confirmed',
			week: '2026-11-09',
		},
		{
			entryId,
			markedBy: setup.board.id,
			reason: 'Feiertage',
			state: 'dropped',
			week: '2026-11-02',
		},
	]);
	return id;
}

describe('weekly entries of the maintenance', () => {
	const apps: TestApp[] = [];

	afterEach(async () => {
		await Promise.all(apps.splice(0).map(async (app) => app.close()));
	});

	async function start(): Promise<Setup> {
		const setup = await startMaintenance();
		apps.push(setup.app);
		return setup;
	}

	describe('creating', () => {
		it('stores the Monday of a week that may be past, and no date', async () => {
			const setup = await start();

			const id = await createWeekly(setup);

			await expect(read(setup, id)).resolves.toMatchObject({
				dates: [],
				rhythmStart: '2026-11-02',
				weekly: { marks: [], periods: [{ from: '2026-11-02', to: null }] },
			});
		});

		it('is listed with its weeks, and a single-date entry without any', async () => {
			const setup = await start();
			const weekly = await createWeekly(setup);
			const single = await create(setup);
			await addMarks(setup, weekly);

			const entries = await list(setup);

			const byId = new Map(entries.map((entry) => [entry.id, entry]));

			expect(byId.get(weekly)).toMatchObject({
				dates: [],
				weekly: {
					marks: [
						{ reason: 'Feiertage', state: 'dropped', week: '2026-11-02' },
						{ result: 'no_findings', state: 'confirmed', week: '2026-11-09' },
					],
					periods: [{ from: '2026-11-02', to: null }],
				},
			});
			expect(byId.get(single)?.weekly).toBeNull();
			expect(byId.get(single)?.dates).toMatchObject([{ due: BARE.due, state: 'open' }]);
		});

		it('treats every two weeks as single dates', async () => {
			const setup = await start();

			const id = await create(setup, { interval: { count: 2, unit: 'week' } });

			const entry = await read(setup, id);

			expect(entry.weekly).toBeNull();
			expect(datesOf(entry)).toStrictEqual([['open', BARE.due]]);
		});
	});

	describe('changing the rhythm', () => {
		it.each<[string, Changes, Changes]>([
			['from every week', WEEKLY, { interval: { count: 1, unit: 'month' } }],
			['to every week', {}, { interval: { count: 1, unit: 'week' } }],
		])('is refused %s', async (_case, before, after) => {
			const setup = await start();
			const id = await create(setup, before);

			const res = await send(setup, ['put', `/${id}`], {
				...fieldsOf({ ...before, ...after }),
				revision: 1,
			});

			expect(answerOf(res)).toStrictEqual(RHYTHM_FIXED);
			await expect(read(setup, id)).resolves.toMatchObject({ revision: 1 });
		});

		it('leaves the weeks alone when anything else changes', async () => {
			const setup = await start();
			const id = await createWeekly(setup);

			const entry = await change(setup, ['put', `/${id}`], {
				...fieldsOf({ ...WEEKLY, name: 'Sichtprüfung Keller' }),
				revision: 1,
			});

			expect(entry).toMatchObject({
				dates: [],
				rhythmStart: '2026-11-02',
				weekly: { periods: [{ from: '2026-11-02', to: null }] },
			});
		});
	});

	describe('ending', () => {
		it('ends the period with the week before the running one', async () => {
			const setup = await start();
			const id = await createWeekly(setup);

			const entry = await end(setup, id, 1);

			expect(entry.dates).toStrictEqual([]);
			expect(entry.endedAt).not.toBeNull();
			expect(entry.weekly?.periods).toStrictEqual([{ from: '2026-11-02', to: '2026-12-28' }]);
		});

		it.each([
			['the running week', '2027-01-08'],
			['a week to come', '2027-03-01'],
		])('removes a period that would be empty: it began in %s', async (_case, due) => {
			const setup = await start();
			const id = await createWeekly(setup, { due });

			await end(setup, id, 1);

			await expect(periodsOf(setup, id)).resolves.toStrictEqual([]);
		});

		it('keeps a week that ran before the running one', async () => {
			const setup = await start();
			const id = await createWeekly(setup, { due: '2027-01-03' });

			await end(setup, id, 1);

			await expect(periodsOf(setup, id)).resolves.toStrictEqual([
				{ from: '2026-12-28', to: '2026-12-28' },
			]);
		});
	});

	describe('the history', () => {
		it('records ending and resuming', async () => {
			const setup = await start();
			const id = await createWeekly(setup);
			await end(setup, id, 1);

			const entry = await resume(setup, id, '2027-01-10', 2);

			expect(entry.history.map(({ kind }) => kind)).toStrictEqual(['resumed', 'ended', 'created']);
		});

		it('stays, as the weeks do, when an ended entry is ended again', async () => {
			const setup = await start();
			const id = await createWeekly(setup);
			await end(setup, id, 1);
			setup.setTime('2027-01-20T09:00:00.000Z');

			const entry = await end(setup, id, 2);

			expect(entry.weekly?.periods).toStrictEqual([{ from: '2026-11-02', to: '2026-12-28' }]);
			expect(entry.history.map(({ kind }) => kind)).toStrictEqual(['ended', 'created']);
		});
	});

	describe('resuming', () => {
		it.each([
			['a day before the end', '2026-12-01', '2027-01-04'],
			['a day in the running week', '2027-01-08', '2027-01-04'],
			['a later day', '2027-02-03', '2027-02-01'],
		])('opens a period that never overlaps, with %s', async (_case, due, from) => {
			const setup = await start();
			const id = await createWeekly(setup);
			await end(setup, id, 1);

			const entry = await resume(setup, id, due, 2);

			expect(entry).toMatchObject({
				dates: [],
				endedAt: null,
				rhythmStart: from,
				weekly: {
					periods: [
						{ from: '2026-11-02', to: '2026-12-28' },
						{ from, to: null },
					],
				},
			});
		});

		it('can be ended and resumed again in the same week', async () => {
			const setup = await start();
			const id = await createWeekly(setup);
			await end(setup, id, 1);
			await resume(setup, id, '2026-11-02', 2);
			await end(setup, id, 3);

			await resume(setup, id, '2026-11-02', 4);

			await expect(periodsOf(setup, id)).resolves.toStrictEqual([
				{ from: '2026-11-02', to: '2026-12-28' },
				{ from: '2027-01-04', to: null },
			]);
		});

		it('starts at the chosen week when no period is left', async () => {
			const setup = await start();
			const id = await createWeekly(setup, { due: '2027-01-08' });
			await end(setup, id, 1);

			await resume(setup, id, '2026-12-16', 2);

			await expect(periodsOf(setup, id)).resolves.toStrictEqual([{ from: '2026-12-14', to: null }]);
		});
	});

	describe('deleting and past executions', () => {
		it('deletes a weekly entry without marks', async () => {
			const setup = await start();
			const id = await createWeekly(setup);

			const res = await send(setup, ['delete', `/${id}`], { revision: 1 });

			expect(answerOf(res)).toStrictEqual(DONE);
			await expect(setup.db.$count(maintenanceWeekPeriods)).resolves.toBe(0);
		});

		it('refuses to delete one with a marked week', async () => {
			const setup = await start();
			const id = await createWeekly(setup);
			await addMarks(setup, id);

			const res = await send(setup, ['delete', `/${id}`], { revision: 1 });

			expect(answerOf(res)).toStrictEqual(LOGGED);
		});

		it('takes no past execution, which would give it a date', async () => {
			const setup = await start();
			const id = await createWeekly(setup);

			const res = await send(setup, ['post', `/${id}/past`], {
				doneOn: '2027-01-05',
				note: null,
				participants: null,
				reportSeen: false,
				result: 'no_findings',
				revision: 1,
			});

			expect(answerOf(res)).toStrictEqual(INVALID);
			await expect(read(setup, id)).resolves.toMatchObject({ dates: [], revision: 1 });
		});
	});

	describe('the checks of the database', () => {
		it('refuse a second open period', async () => {
			const setup = await start();
			const entryId = await createWeekly(setup);

			await expect(
				failureOf(async () =>
					setup.db.insert(maintenanceWeekPeriods).values({ entryId, fromWeek: '2027-01-04' }),
				),
			).resolves.toContain('maintenance_week_periods_open_idx');
		});

		it.each([
			['from_week', { fromWeek: '2027-01-05', toWeek: '2027-01-11' }],
			['to_week', { fromWeek: '2027-01-11', toWeek: '2027-01-04' }],
		])('refuse a period with a wrong %s', async (name, weeks) => {
			const setup = await start();
			const entryId = await create(setup);

			await expect(
				failureOf(async () =>
					setup.db.insert(maintenanceWeekPeriods).values({ entryId, ...weeks }),
				),
			).resolves.toContain(`maintenance_week_periods_${name}_check`);
		});

		it.each<[string, string, (confirmationId: string) => Partial<NewWeek>]>([
			['state', 'confirmed without a confirmation', () => ({ result: 'no_findings' })],
			['state', 'dropped without a reason', () => ({ state: 'dropped' })],
			[
				'state',
				'dropped with a result',
				() => ({ reason: 'Feiertage', result: 'no_findings', state: 'dropped' }),
			],
			[
				'state',
				'dropped with a note',
				() => ({ note: 'Laub', reason: 'Feiertage', state: 'dropped' }),
			],
			[
				'state',
				'dropped with a confirmation',
				(confirmationId) => ({ confirmationId, reason: 'Feiertage', state: 'dropped' }),
			],
			[
				'state',
				'confirmed with a reason',
				(confirmationId) => ({ confirmationId, reason: 'Feiertage', result: 'no_findings' }),
			],
			[
				'defect',
				'a defect without a note',
				(confirmationId) => ({ confirmationId, result: 'defect' }),
			],
			['week', 'a Tuesday', () => ({ reason: 'Feiertage', state: 'dropped', week: '2027-01-05' })],
		])('refuse a week against the %s check: %s', async (name, _case, columnsOf) => {
			const setup = await start();
			const entryId = await createWeekly(setup);
			const confirmationId = await addMarks(setup, entryId);
			const row: NewWeek = {
				entryId,
				markedBy: setup.board.id,
				state: 'confirmed',
				week: '2027-01-04',
				...columnsOf(confirmationId),
			};

			await expect(
				failureOf(async () => setup.db.insert(maintenanceWeeks).values(row)),
			).resolves.toContain(`maintenance_weeks_${name}_check`);
		});

		it('refuse a result that is none', async () => {
			const setup = await start();
			const entryId = await createWeekly(setup);
			await addMarks(setup, entryId);

			await expect(
				failureOf(async () =>
					setup.db
						.update(maintenanceWeeks)
						.set({ result: sql`'unknown'` })
						.where(eq(maintenanceWeeks.state, 'confirmed')),
				),
			).resolves.toContain('maintenance_weeks_result_check');
		});

		it('refuse a file of both a date and a confirmation', async () => {
			const setup = await start();
			const dated = await create(setup);
			const { dates } = await read(setup, dated);
			const confirmationId = await addMarks(setup, await createWeekly(setup));

			await expect(
				failureOf(async () =>
					setup.db.insert(maintenanceFiles).values({
						confirmationId,
						contentType: 'application/pdf',
						dateId: dates[0].id,
						name: 'Liste.pdf',
						size: 8,
						storageKey: 'attachments/both',
						uploaderId: setup.board.id,
					}),
				),
			).resolves.toContain('maintenance_files_owner_check');
		});

		it('refuse a file of neither a date nor a confirmation', async () => {
			const setup = await start();

			await expect(
				failureOf(async () =>
					setup.db.insert(maintenanceFiles).values({
						contentType: 'application/pdf',
						name: 'Liste.pdf',
						size: 8,
						storageKey: 'attachments/none',
						uploaderId: setup.board.id,
					}),
				),
			).resolves.toContain('maintenance_files_owner_check');
		});
	});
});
