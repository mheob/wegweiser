/* oxlint-disable typescript/prefer-readonly-parameter-types -- answers and rows are mutable types */
import { randomUUID } from 'node:crypto';

import type { MaintenanceDetail, Role } from '@wegweiser/shared';
import { sql } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { maintenanceConfirmations, maintenanceEvents, maintenanceWeeks } from '#/db/schema';
import { asOwner } from '#test/db-roles';
import { captureLogs } from '#test/logs';
import {
	type Setup,
	MAINTENANCE,
	NOW,
	change,
	create,
	read,
	send,
	startMaintenance,
} from '#test/maintenance';
import { kindsOf } from '#test/maintenance-dates';
import { checked, confirmWeeks, createWeekly } from '#test/maintenance-weeks';
import type { TestApp } from '#test/test-app';
import { type Route, answerOf, signedIn, write, writeRequest } from '#test/users';

// The app's time is Sunday, 10 January 2027: the running week began on 4 January.

const EVIL_ORIGIN = 'https://evil.example';
const FIRST = '2026-11-02';
const SECOND = '2026-11-09';
const THIRD = '2026-11-16';
const RUNNING = '2027-01-04';
const NEXT = '2027-01-11';
const REASON = 'Feiertage';
const DEFECT = { note: 'Licht im Keller defekt', result: 'defect', week: SECOND };

const UNAUTHENTICATED = { body: { error: 'unauthenticated' }, status: 401 };
const FORBIDDEN = { body: { error: 'forbidden' }, status: 403 };
const NOT_FOUND = { body: { error: 'not_found' }, status: 404 };
const INVALID = { body: { error: 'invalid_request' }, status: 400 };
const CLOSED = { body: { error: 'maintenance_date_closed' }, status: 409 };
const CHANGED = { body: { error: 'maintenance_changed' }, status: 409 };

type Action = 'confirm' | 'drop' | 'reset';

/**
 * @param action - What to do with the weeks.
 * @param weeks - Their Mondays.
 * @param revision - The revision the change is based on.
 * @returns The body of the request.
 */
function bodyOf(action: Action, weeks: readonly string[], revision = 1): object {
	if (action === 'confirm') return { revision, weeks: weeks.map((week) => checked(week)) };
	return action === 'drop' ? { reason: REASON, revision, weeks } : { revision, weeks };
}

/**
 * @param entryId - An entry.
 * @returns The three writes of weeks, with their bodies.
 */
function writes(entryId: string): readonly (readonly [Route, object])[] {
	return (['confirm', 'drop', 'reset'] as const).map((action) => [
		['post', `/${entryId}/weeks/${action}`],
		bodyOf(action, [FIRST]),
	]);
}

// oxlint-disable-next-line max-params -- where, which entry, which weeks and the revision
async function drop(
	setup: Setup,
	id: string,
	weeks: readonly string[],
	revision = 1,
): Promise<MaintenanceDetail> {
	return change(setup, ['post', `/${id}/weeks/drop`], bodyOf('drop', weeks, revision));
}

// oxlint-disable-next-line max-params -- where, which entry, which weeks and the revision
async function reset(
	setup: Setup,
	id: string,
	weeks: readonly string[],
	revision: number,
): Promise<MaintenanceDetail> {
	return change(setup, ['post', `/${id}/weeks/reset`], bodyOf('reset', weeks, revision));
}

/**
 * @param entry - An entry.
 * @returns Its marks as week and state.
 */
function marksOf(entry: MaintenanceDetail): [string, string][] {
	return (entry.weekly?.marks ?? []).map(({ state, week }) => [week, state]);
}

async function expectUnchanged(setup: Setup, id: string): Promise<void> {
	await expect(read(setup, id)).resolves.toMatchObject({ revision: 1, weekly: { marks: [] } });
	await expect(setup.db.$count(maintenanceConfirmations)).resolves.toBe(0);
}

describe('the weeks of weekly entries', () => {
	const apps: TestApp[] = [];

	afterEach(async () => {
		await Promise.all(apps.splice(0).map(async (app) => app.close()));
	});

	async function start(): Promise<Setup> {
		const setup = await startMaintenance();
		apps.push(setup.app);
		return setup;
	}

	it('confirms, drops and takes back a first week whose Monday is in 1999', async () => {
		const setup = await start();
		const id = await createWeekly(setup, { due: '2000-01-01' });
		const first = '1999-12-27';

		await confirmWeeks(setup, id, [first]);

		expect(marksOf(await read(setup, id))).toStrictEqual([[first, 'confirmed']]);

		const open = await reset(setup, id, [first], 2);

		expect(marksOf(open)).toStrictEqual([]);
		expect(marksOf(await drop(setup, id, [first], 3))).toStrictEqual([[first, 'dropped']]);
	});

	describe('their protection', () => {
		it('refuses every route without a session and from a foreign origin', async () => {
			const setup = await start();
			const id = await createWeekly(setup);

			for (const [[method, route], body] of writes(id)) {
				const url = `${MAINTENANCE}${route}`;
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const anonymous = await writeRequest(setup.app, method, url).send(body);
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const foreign = await write(setup.app, setup.board.cookie, [method, url])
					.set('Origin', EVIL_ORIGIN)
					.send(body);

				expect(answerOf(anonymous)).toStrictEqual(UNAUTHENTICATED);
				expect(answerOf(foreign)).toStrictEqual(FORBIDDEN);
			}

			await expectUnchanged(setup, id);
		});

		it.each<[string, Role]>([
			['an admin', 'admin'],
			['the property management', 'property_management'],
			['the house staff', 'house_staff'],
		])('refuses %s without the role Beirat on every route', async (_case, role) => {
			const setup = await start();
			const id = await createWeekly(setup);
			const person = { ...setup, board: await signedIn(setup.app, { roles: [role] }) };

			for (const [route, body] of writes(id)) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await send(person, route, body))).toStrictEqual(FORBIDDEN);
			}

			await expectUnchanged(setup, id);
		});

		it('refuses invalid ids and bodies, and does not find unknown entries', async () => {
			const setup = await start();
			const id = await createWeekly(setup);
			const bodies: [Action, object][] = [
				['confirm', { weeks: [checked(FIRST)] }],
				['confirm', bodyOf('confirm', [])],
				['confirm', bodyOf('confirm', [FIRST, FIRST])],
				['confirm', bodyOf('confirm', ['2026-11-03'])],
				['confirm', { revision: 1, weeks: [{ ...DEFECT, note: ' ' }] }],
				['drop', { revision: 1, weeks: [FIRST] }],
				['drop', { reason: ' ', revision: 1, weeks: [FIRST] }],
				['drop', bodyOf('drop', [FIRST, FIRST])],
				['reset', { weeks: [FIRST] }],
				['reset', bodyOf('reset', ['x'])],
				['reset', { ...bodyOf('reset', [FIRST]), reason: REASON }],
			];

			for (const [action, body] of bodies) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const res = await send(setup, ['post', `/${id}/weeks/${action}`], body);

				expect(answerOf(res)).toStrictEqual(INVALID);
			}
			for (const [route, body] of writes('x')) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await send(setup, route, body))).toStrictEqual(INVALID);
			}
			for (const [route, body] of writes(randomUUID())) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await send(setup, route, body))).toStrictEqual(NOT_FOUND);
			}

			await expectUnchanged(setup, id);
		});

		it('names no note in a log or an error when a write fails', async () => {
			const setup = await start();
			const id = await createWeekly(setup);
			await asOwner(setup.db, async () => {
				await setup.db.execute(
					sql`create function refuse() returns trigger language plpgsql as 'begin raise exception ''refused''; end'`,
				);
				await setup.db.execute(
					sql`create trigger refuse before insert on maintenance_weeks for each row execute function refuse()`,
				);
			});
			const logs = captureLogs();

			const res = await send(setup, ['post', `/${id}/weeks/confirm`], {
				revision: 1,
				weeks: [{ ...DEFECT, note: 'Vertraulich' }],
			});

			expect(res.status).toBe(500);
			expect(JSON.stringify(res.body)).not.toContain('Vertraulich');
			expect(logs()).not.toContain('Vertraulich');

			await expectUnchanged(setup, id);
		});
	});

	describe('confirming', () => {
		it('writes one confirmation for all its weeks', async () => {
			const setup = await start();
			const id = await createWeekly(setup);

			const entry = await change(setup, ['post', `/${id}/weeks/confirm`], {
				revision: 1,
				weeks: [DEFECT, checked(FIRST)],
			});
			const { confirmationId } = entry;

			expect(entry.revision).toBe(2);
			expect(entry.confirmations).toStrictEqual([
				{
					createdAt: NOW.toISOString(),
					createdBy: { active: true, id: setup.board.id, name: 'Erika Beispiel' },
					files: [],
					id: confirmationId,
				},
			]);
			expect(entry.weekly?.marks).toStrictEqual([
				{ ...checked(FIRST), confirmationId, reason: null, state: 'confirmed' },
				{ ...DEFECT, confirmationId, reason: null, state: 'confirmed' },
			]);
			await expect(setup.db.select().from(maintenanceWeeks)).resolves.toMatchObject([
				{ markedAt: NOW, markedBy: setup.board.id },
				{ markedAt: NOW, markedBy: setup.board.id },
			]);
			await expect(read(setup, id)).resolves.not.toHaveProperty('confirmationId');
		});

		it('takes the running week', async () => {
			const setup = await start();
			const id = await createWeekly(setup);
			await confirmWeeks(setup, id, [RUNNING]);

			expect(marksOf(await read(setup, id))).toStrictEqual([[RUNNING, 'confirmed']]);
		});

		it('takes a past week of an ended entry, but not the one it ended in', async () => {
			const setup = await start();
			const id = await createWeekly(setup);
			await change(setup, ['post', `/${id}/end`], { revision: 1 });

			const res = await send(
				setup,
				['post', `/${id}/weeks/confirm`],
				bodyOf('confirm', [RUNNING], 2),
			);
			await confirmWeeks(setup, id, [FIRST], 2);

			expect(answerOf(res)).toStrictEqual(INVALID);
			expect(marksOf(await read(setup, id))).toStrictEqual([[FIRST, 'confirmed']]);
		});

		it('lets only the first of two with the same revision through', async () => {
			const setup = await start();
			const id = await createWeekly(setup);
			const route: Route = ['post', `/${id}/weeks/confirm`];

			const answers = await Promise.all([
				send(setup, route, bodyOf('confirm', [FIRST, SECOND])),
				send(setup, route, bodyOf('confirm', [SECOND, THIRD])),
			]);

			const refused = answers.filter(({ status }) => status !== 200);

			expect(refused.map((res) => answerOf(res))).toStrictEqual([CHANGED]);
			await expect(setup.db.$count(maintenanceConfirmations)).resolves.toBe(1);
			await expect(setup.db.$count(maintenanceWeeks)).resolves.toBe(2);
		});
	});

	describe.each<Action>(['confirm', 'drop'])('to %s', (action) => {
		it.each([
			['a future week', [FIRST, NEXT]],
			['a week before the first', [FIRST, '2026-10-26']],
		])('refuses %s and writes nothing', async (_case, weeks) => {
			const setup = await start();
			const id = await createWeekly(setup);

			const res = await send(setup, ['post', `/${id}/weeks/${action}`], bodyOf(action, weeks));

			expect(answerOf(res)).toStrictEqual(INVALID);

			await expectUnchanged(setup, id);
		});

		it('refuses an entry with single dates', async () => {
			const setup = await start();
			const id = await create(setup, { interval: { count: 2, unit: 'week' } });

			const res = await send(setup, ['post', `/${id}/weeks/${action}`], bodyOf(action, [FIRST]));

			expect(answerOf(res)).toStrictEqual(INVALID);
			await expect(read(setup, id)).resolves.toMatchObject({ confirmations: [], revision: 1 });
		});

		it('refuses a marked week and writes nothing', async () => {
			const setup = await start();
			const id = await createWeekly(setup);
			await confirmWeeks(setup, id, [FIRST]);
			await drop(setup, id, [SECOND], 2);
			const before = await read(setup, id);

			for (const marked of [FIRST, SECOND]) {
				const body = bodyOf(action, [THIRD, marked], 3);
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const res = await send(setup, ['post', `/${id}/weeks/${action}`], body);

				expect(answerOf(res)).toStrictEqual(CLOSED);
			}

			await expect(read(setup, id)).resolves.toStrictEqual(before);
		});

		it('refuses an old revision', async () => {
			const setup = await start();
			const id = await createWeekly(setup);
			await drop(setup, id, [FIRST]);

			const res = await send(setup, ['post', `/${id}/weeks/${action}`], bodyOf(action, [SECOND]));

			expect(answerOf(res)).toStrictEqual(CHANGED);
		});
	});

	describe('dropping', () => {
		it('marks the weeks with the reason, without a confirmation', async () => {
			const setup = await start();
			const id = await createWeekly(setup);

			const entry = await drop(setup, id, [SECOND, FIRST]);

			const dropped = {
				confirmationId: null,
				note: null,
				reason: REASON,
				result: null,
				state: 'dropped',
			};

			expect(entry).toMatchObject({ confirmations: [], revision: 2 });
			expect(entry.weekly?.marks).toStrictEqual([
				{ ...dropped, week: FIRST },
				{ ...dropped, week: SECOND },
			]);
			expect(entry).not.toHaveProperty('confirmationId');
		});
	});

	describe('taking back', () => {
		it('removes the marks, and a confirmation only with its last week', async () => {
			const setup = await start();
			const id = await createWeekly(setup);
			const first = await confirmWeeks(setup, id, [FIRST, SECOND]);
			const other = await confirmWeeks(setup, id, [THIRD], 2);

			const half = await reset(setup, id, [FIRST], 3);

			expect(marksOf(half)).toStrictEqual([
				[SECOND, 'confirmed'],
				[THIRD, 'confirmed'],
			]);
			expect(half.confirmations.map((confirmation) => confirmation.id).toSorted()).toStrictEqual(
				[first, other].toSorted(),
			);

			const entry = await reset(setup, id, [SECOND], 4);

			expect(marksOf(entry)).toStrictEqual([[THIRD, 'confirmed']]);
			expect(entry.confirmations).toMatchObject([{ id: other }]);
			await expect(setup.db.$count(maintenanceConfirmations)).resolves.toBe(1);
		});

		it('takes back confirmed and dropped weeks at once, which can be marked again', async () => {
			const setup = await start();
			const id = await createWeekly(setup);
			await confirmWeeks(setup, id, [FIRST]);
			await drop(setup, id, [SECOND], 2);

			const entry = await reset(setup, id, [SECOND, FIRST], 3);

			expect(entry).toMatchObject({ confirmations: [], revision: 4, weekly: { marks: [] } });

			await confirmWeeks(setup, id, [FIRST, SECOND], 4);

			expect(marksOf(await read(setup, id))).toStrictEqual([
				[FIRST, 'confirmed'],
				[SECOND, 'confirmed'],
			]);
		});

		it('touches no other entry with the same week', async () => {
			const setup = await start();
			const id = await createWeekly(setup);
			const other = await createWeekly(setup);
			await confirmWeeks(setup, id, [FIRST]);
			await confirmWeeks(setup, other, [FIRST]);

			await reset(setup, id, [FIRST], 2);

			await expect(read(setup, other)).resolves.toMatchObject({
				confirmations: [{}],
				revision: 2,
				weekly: { marks: [{ week: FIRST }] },
			});
		});

		it('refuses a week without a mark, and an old revision', async () => {
			const setup = await start();
			const id = await createWeekly(setup);
			await confirmWeeks(setup, id, [FIRST]);
			const route: Route = ['post', `/${id}/weeks/reset`];

			const unmarked = await send(setup, route, bodyOf('reset', [FIRST, SECOND], 2));
			const old = await send(setup, route, bodyOf('reset', [FIRST], 1));

			expect(answerOf(unmarked)).toStrictEqual(INVALID);
			expect(answerOf(old)).toStrictEqual(CHANGED);
			await expect(read(setup, id)).resolves.toMatchObject({
				revision: 2,
				weekly: { marks: [{ week: FIRST }] },
			});
		});

		it('makes the entry deletable again', async () => {
			const setup = await start();
			const id = await createWeekly(setup);
			await confirmWeeks(setup, id, [FIRST]);
			await reset(setup, id, [FIRST], 2);

			const res = await send(setup, ['delete', `/${id}`], { revision: 3 });

			expect(res.status).toBe(204);
		});
	});

	it('names the weeks in the history, oldest first, and no text a person wrote', async () => {
		const setup = await start();
		const id = await createWeekly(setup);
		await change(setup, ['post', `/${id}/weeks/confirm`], {
			revision: 1,
			weeks: [DEFECT, checked(FIRST)],
		});
		await drop(setup, id, [THIRD], 2);

		const entry = await reset(setup, id, [THIRD, FIRST], 3);

		expect(kindsOf(entry)).toStrictEqual([
			'weeks_reset',
			'weeks_dropped',
			'weeks_confirmed',
			'created',
		]);
		expect(entry.history).toMatchObject([
			{ actor: { id: setup.board.id }, date: null, fields: [], weeks: [FIRST, THIRD] },
			{ weeks: [THIRD] },
			{ weeks: [FIRST, SECOND] },
			{},
		]);
		expect(entry.history[3]).not.toHaveProperty('weeks');

		const events = await setup.db.select({ data: maintenanceEvents.data }).from(maintenanceEvents);

		expect(JSON.stringify(events)).not.toContain(DEFECT.note);
		expect(JSON.stringify(events)).not.toContain(REASON);
	});
});
