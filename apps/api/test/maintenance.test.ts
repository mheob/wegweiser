/* oxlint-disable typescript/prefer-readonly-parameter-types -- answers and rows are mutable types */
import { randomUUID } from 'node:crypto';

import {
	API_PATHS,
	type CreateMaintenanceRequest,
	type ListedMaintenance,
	type MaintenanceDetail,
	type MaintenanceInput,
	type Role,
	createdResponseSchema,
	maintenanceDetailSchema,
	maintenanceListResponseSchema,
	maintenancePeopleResponseSchema,
} from '@wegweiser/shared';
import { and, eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import {
	maintenanceDates,
	maintenanceEntries,
	maintenanceEvents,
	maintenanceResponsible,
	serviceProviders,
	userRoles,
	users,
} from '#/db/schema';
import { changeEntry, closeDate } from '#/maintenance/maintenance-change';
import { countQueries } from '#test/count-queries';
import { asOwner, failureOf } from '#test/db-roles';
import { captureLogs } from '#test/logs';
import { createTestApp, type TestApp } from '#test/test-app';
import {
	type Route,
	type SignedIn,
	answerOf,
	createUser,
	signedIn,
	write,
	writeRequest,
} from '#test/users';

const MAINTENANCE = API_PATHS.maintenance;
const EVIL_ORIGIN = 'https://evil.example';
const NOW = new Date('2027-01-10T09:00:00.000Z');

const UNAUTHENTICATED = { body: { error: 'unauthenticated' }, status: 401 };
const FORBIDDEN = { body: { error: 'forbidden' }, status: 403 };
const NOT_FOUND = { body: { error: 'not_found' }, status: 404 };
const INVALID = { body: { error: 'invalid_request' }, status: 400 };
const CHANGED = { body: { error: 'maintenance_changed' }, status: 409 };
const LOGGED = { body: { error: 'maintenance_logged' }, status: 409 };
const NOT_ASSIGNABLE = { body: { error: 'not_assignable' }, status: 409 };
const IN_USE = { body: { error: 'provider_in_use' }, status: 409 };
const DONE = { body: {}, status: 204 };

/** An inspection every quarter by the property management, due at the end of March. */
const BARE = {
	announceDays: null,
	due: '2027-03-31',
	interval: { count: 3, unit: 'month' },
	kind: 'inspection',
	name: 'Sichtprüfung Gelände',
	note: null,
	performer: 'property_management',
	place: 'Gelände',
	providerId: null,
	reportExpected: false,
	responsibleIds: [],
} satisfies CreateMaintenanceRequest;

const NOTE = {
	content: [{ content: [{ text: 'Schlüssel beim Beirat.', type: 'text' }], type: 'paragraph' }],
	type: 'doc',
} satisfies MaintenanceInput['note'];

type NewDate = typeof maintenanceDates.$inferInsert;

interface Setup {
	readonly app: TestApp;
	readonly db: Db;
	readonly board: SignedIn;
	/** Moves the app's time. */
	readonly setTime: (time: string) => void;
}

type Changes = Readonly<Partial<CreateMaintenanceRequest>>;

/**
 * @param changes - What differs from `BARE`.
 * @returns The fields of an entry, without a due date.
 */
function fieldsOf(changes: Changes = {}): MaintenanceInput {
	const { due: _due, ...fields } = { ...BARE, ...changes };
	return fields;
}

/**
 * @param setup - The app.
 * @param path - What follows `/api/maintenance`.
 * @returns The answer to the board.
 */
async function get(setup: Setup, path = ''): Promise<request.Response> {
	return request(setup.app.getHttpServer())
		.get(`${MAINTENANCE}${path}`)
		.set('Cookie', setup.board.cookie);
}

/**
 * @param setup - The app.
 * @param id - The entry.
 * @returns The entry as the board reads it.
 */
async function read(setup: Setup, id: string): Promise<MaintenanceDetail> {
	const res = await get(setup, `/${id}`);

	expect(res.status).toBe(200);

	return maintenanceDetailSchema.parse(res.body);
}

/**
 * @param setup - The app.
 * @returns Every entry as the board reads the list.
 */
async function list(setup: Setup): Promise<ListedMaintenance[]> {
	const res = await get(setup);

	expect(res.status).toBe(200);

	return maintenanceListResponseSchema.parse(res.body).entries;
}

/**
 * @param setup - The app.
 * @param route - The method and what follows `/api/maintenance`.
 * @param body - The body.
 * @returns The answer to the board.
 */
async function send(setup: Setup, route: Route, body: object): Promise<request.Response> {
	const [method, path] = route;
	return write(setup.app, setup.board.cookie, [method, `${MAINTENANCE}${path}`]).send(body);
}

/**
 * @param setup - The app.
 * @param changes - What differs from `BARE`.
 * @returns The new entry's id.
 */
async function create(setup: Setup, changes: Changes = {}): Promise<string> {
	const res = await send(setup, ['post', ''], { ...BARE, ...changes });

	expect(res.status).toBe(201);

	return createdResponseSchema.parse(res.body).id;
}

/**
 * @param setup - The app.
 * @param route - The method and what follows `/api/maintenance`.
 * @param body - The body.
 * @returns The entry the change answered.
 */
async function change(setup: Setup, route: Route, body: object): Promise<MaintenanceDetail> {
	const res = await send(setup, route, body);

	expect(res.status).toBe(200);

	return maintenanceDetailSchema.parse(res.body);
}

/**
 * Stores dates past the routes.
 *
 * @param setup - The app.
 * @param entryId - The entry.
 * @param dates - What differs from a date that was done without findings.
 * @returns The ids, in their order.
 */
async function addDone(
	setup: Setup,
	entryId: string,
	dates: readonly Partial<NewDate>[],
): Promise<string[]> {
	const rows = dates.map((date): NewDate => {
		const due = date.due ?? '2026-12-31';
		return {
			closedAt: NOW,
			closedBy: setup.board.id,
			doneOn: due,
			due,
			entryId,
			originalDue: due,
			result: 'no_findings',
			state: 'done',
			...date,
		};
	});
	const added = await setup.db
		.insert(maintenanceDates)
		.values(rows)
		.returning({ id: maintenanceDates.id });
	return added.map(({ id }: Readonly<{ id: string }>) => id);
}

/**
 * @param setup - The app.
 * @param entryId - The entry, whose open date changes past the routes.
 * @param columns - The new values.
 */
async function setOpenDate(
	setup: Setup,
	entryId: string,
	columns: Readonly<Partial<NewDate>>,
): Promise<void> {
	await setup.db
		.update(maintenanceDates)
		.set(columns)
		.where(and(eq(maintenanceDates.entryId, entryId), eq(maintenanceDates.state, 'open')));
}

/**
 * @param setup - The app.
 * @param company - Its name.
 * @param archivedAt - When it was archived.
 * @returns The id of a new provider.
 */
async function addProvider(
	setup: Setup,
	company = 'Beispiel Aufzüge GmbH',
	archivedAt: Readonly<Date> | null = null,
): Promise<string> {
	const [{ id }] = await setup.db
		.insert(serviceProviders)
		.values({ archivedAt, company, createdBy: setup.board.id, phone: '+49 800 5550101' })
		.returning({ id: serviceProviders.id });
	return id;
}

/**
 * @param providerId - A provider.
 * @returns What differs from `BARE` when it carries the entry out.
 */
function withProvider(providerId: string): Changes {
	return { performer: 'provider', providerId };
}

/**
 * @param entry - An entry.
 * @returns Its dates as state and due date.
 */
function datesOf(entry: Readonly<Pick<MaintenanceDetail, 'dates'>>): [string, string][] {
	return entry.dates.map(({ due, state }) => [state, due]);
}

/**
 * @param id - An entry.
 * @returns Every write route, with a valid body.
 */
function writeRoutes(id: string): { body: object; route: Route }[] {
	return [
		{ body: BARE, route: ['post', ''] },
		{ body: { ...fieldsOf(), revision: 1 }, route: ['put', `/${id}`] },
		{ body: { revision: 1 }, route: ['post', `/${id}/end`] },
		{ body: { due: '2027-06-30', revision: 1 }, route: ['post', `/${id}/resume`] },
		{ body: { revision: 1 }, route: ['delete', `/${id}`] },
	];
}

describe('the maintenance api', () => {
	let app: TestApp | undefined;

	async function start(): Promise<Setup> {
		let time = NOW;
		app = await createTestApp({ clock: { now: () => new Date(time) } });
		const board = await signedIn(app, { name: 'Erika Beispiel', roles: ['board'] });
		return {
			app,
			board,
			db: app.get<Db>(DB),
			setTime: (next) => {
				time = new Date(next);
			},
		};
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	describe('creating and reading', () => {
		it('keeps every field and starts with one open date', async () => {
			const setup = await start();
			const providerId = await addProvider(setup);
			const paula = await createUser(setup.app, { name: 'Paula Probe' });
			const id = await create(setup, {
				announceDays: 7,
				due: '2027-02-28',
				interval: { count: 2, unit: 'year' },
				kind: 'maintenance',
				name: ' Wartung Aufzug 1 ',
				note: NOTE,
				performer: 'provider',
				place: 'Aufzug 1',
				providerId,
				reportExpected: true,
				responsibleIds: [paula.id, setup.board.id],
			});

			const entry = await read(setup, id);
			const [date] = entry.dates;

			expect(entry).toStrictEqual({
				announceDays: 7,
				dates: [
					{
						announcedOn: null,
						appointment: null,
						doneOn: null,
						dropReason: null,
						due: '2027-02-28',
						files: [],
						id: date.id,
						note: null,
						originalDue: '2027-02-28',
						outage: null,
						participants: null,
						reportSeenAt: null,
						result: null,
						state: 'open',
					},
				],
				endedAt: null,
				history: [
					{
						actor: { active: true, id: setup.board.id, name: 'Erika Beispiel' },
						date: null,
						fields: [],
						id: entry.history[0].id,
						kind: 'created',
						occurredAt: NOW.toISOString(),
					},
				],
				id,
				interval: { count: 2, unit: 'year' },
				kind: 'maintenance',
				name: 'Wartung Aufzug 1',
				note: NOTE,
				performer: 'provider',
				place: 'Aufzug 1',
				provider: { archived: false, company: 'Beispiel Aufzüge GmbH', id: providerId },
				reportExpected: true,
				responsible: [
					{ active: true, id: setup.board.id, name: 'Erika Beispiel' },
					{ active: true, id: paula.id, name: 'Paula Probe' },
				],
				revision: 1,
				rhythmStart: '2027-02-28',
			});
		});

		it('keeps an entry without repetition', async () => {
			const setup = await start();
			const id = await create(setup, { interval: { unit: 'once' } });

			await expect(read(setup, id)).resolves.toMatchObject({ interval: { unit: 'once' } });
		});

		it('answers appointment and outage with times as people enter them', async () => {
			const setup = await start();
			const id = await create(setup);
			await setOpenDate(setup, id, {
				appointmentDate: '2027-03-20',
				appointmentTime: '09:30',
				outageFromDate: '2027-03-20',
				outageFromTime: '09:30',
				outageText: 'Aufzug 1 steht still',
				outageUntilDate: '2027-03-21',
			});

			const { dates } = await read(setup, id);

			expect(dates).toMatchObject([
				{
					appointment: { date: '2027-03-20', time: '09:30' },
					outage: {
						from: { date: '2027-03-20', time: '09:30' },
						text: 'Aufzug 1 steht still',
						until: { date: '2027-03-21', time: null },
					},
				},
			]);
		});

		it('lists all entries by place and name in German order, ended ones too', async () => {
			const setup = await start();
			await create(setup, { name: 'Zähler', place: 'Keller' });
			const ended = await create(setup, { name: 'Ärmel', place: 'Keller' });
			await create(setup, { name: 'Wartung', place: 'Aufzug 1' });
			await send(setup, ['post', `/${ended}/end`], { revision: 1 });

			const entries = await list(setup);

			expect(entries.map(({ endedAt, name }) => [name, endedAt])).toStrictEqual([
				['Wartung', null],
				['Ärmel', NOW.toISOString()],
				['Zähler', null],
			]);
		});

		it('lists the open date, missing reports and the last execution; the detail has all', async () => {
			const setup = await start();
			const id = await create(setup, { reportExpected: true });
			const other = await create(setup, { name: 'Ohne Bericht' });
			const seen = { reportSeenAt: NOW, reportSeenBy: setup.board.id };
			const [, missing, last] = await addDone(setup, id, [
				{ due: '2026-03-31', ...seen },
				{ due: '2026-06-30' },
				{ doneOn: '2026-12-20', due: '2026-09-30', ...seen },
			]);
			await addDone(setup, id, [
				{ doneOn: null, due: '2026-12-31', result: null, state: 'not_done' },
			]);
			const [, lastOfOther] = await addDone(setup, other, [
				{ due: '2026-06-30' },
				{ due: '2026-09-30' },
			]);

			const entries = await list(setup);
			const listed = new Map(
				entries.map((entry) => [entry.id, entry.dates.map((date) => date.id)]),
			);
			const detail = await read(setup, id);

			expect(listed.get(id)).toStrictEqual([detail.dates[0].id, last, missing]);
			expect(listed.get(other)).toStrictEqual([expect.any(String), lastOfOther]);
			expect(datesOf(detail)).toStrictEqual([
				['open', '2027-03-31'],
				['not_done', '2026-12-31'],
				['done', '2026-09-30'],
				['done', '2026-06-30'],
				['done', '2026-03-31'],
			]);
		});

		it('reads the list with as many queries for two entries as for one', async () => {
			const setup = await start();
			await create(setup, { responsibleIds: [setup.board.id] });
			const one = await countQueries(setup.app, async () => get(setup));
			await create(setup, { responsibleIds: [setup.board.id] });
			const two = await countQueries(setup.app, async () => get(setup));

			expect(two).toBe(one);
		});
	});

	describe('changing', () => {
		it('replaces every field and records only which ones changed', async () => {
			const setup = await start();
			const id = await create(setup, { responsibleIds: [setup.board.id] });
			const providerId = await addProvider(setup);

			const entry = await change(setup, ['put', `/${id}`], {
				...fieldsOf({
					announceDays: 14,
					interval: { count: 1, unit: 'year' },
					kind: 'maintenance',
					name: 'Wartung Aufzug 2',
					note: NOTE,
					performer: 'provider',
					place: 'Aufzug 2',
					providerId,
					reportExpected: true,
				}),
				revision: 1,
			});

			expect(entry).toMatchObject({
				announceDays: 14,
				interval: { count: 1, unit: 'year' },
				kind: 'maintenance',
				name: 'Wartung Aufzug 2',
				note: NOTE,
				performer: 'provider',
				place: 'Aufzug 2',
				provider: { id: providerId },
				reportExpected: true,
				responsible: [],
				revision: 2,
			});
			await expect(read(setup, id)).resolves.toStrictEqual(entry);

			const [updated] = entry.history;

			expect(updated.kind).toBe('updated');
			expect(updated.fields.toSorted()).toStrictEqual([
				'announceDays',
				'interval',
				'kind',
				'name',
				'note',
				'performer',
				'place',
				'providerId',
				'reportExpected',
				'responsibleIds',
			]);
		});

		it('records nothing when everything stays as it is', async () => {
			const setup = await start();
			const paula = await createUser(setup.app, { name: 'Paula Probe' });
			const people = [setup.board.id, paula.id];
			const id = await create(setup, { note: NOTE, responsibleIds: people });

			const entry = await change(setup, ['put', `/${id}`], {
				...fieldsOf({ note: NOTE, responsibleIds: people.toReversed() }),
				revision: 1,
			});

			expect(entry.revision).toBe(2);
			expect(entry.history.map(({ kind }) => kind)).toStrictEqual(['created']);
		});

		it('starts the rhythm at the open date, as it was moved, only with a new interval', async () => {
			const setup = await start();
			const id = await create(setup);
			await setOpenDate(setup, id, { due: '2027-04-15' });

			const renamed = await change(setup, ['put', `/${id}`], {
				...fieldsOf({ name: 'Neuer Name' }),
				revision: 1,
			});
			const rescheduled = await change(setup, ['put', `/${id}`], {
				...fieldsOf({ interval: { count: 6, unit: 'month' } }),
				revision: 2,
			});

			expect(renamed.rhythmStart).toBe('2027-03-31');
			expect(rescheduled.rhythmStart).toBe('2027-04-15');
			expect(rescheduled.dates).toMatchObject([{ due: '2027-04-15', originalDue: '2027-03-31' }]);
		});

		it('refuses a second save of the same revision and changes nothing', async () => {
			const setup = await start();
			const id = await create(setup);
			const first = await change(setup, ['put', `/${id}`], {
				...fieldsOf({ name: 'Eins' }),
				revision: 1,
			});

			for (const { body, route } of writeRoutes(id).slice(1)) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await send(setup, route, body))).toStrictEqual(CHANGED);
			}

			await expect(read(setup, id)).resolves.toStrictEqual(first);
		});

		// PGlite runs the two transactions one after the other: this proves the revision check, not the lock.
		it('lets only one of two saves at the same time through', async () => {
			const setup = await start();
			const id = await create(setup);

			const answers = await Promise.all(
				['Eins', 'Zwei'].map(async (name) =>
					send(setup, ['put', `/${id}`], { ...fieldsOf({ name }), revision: 1 }),
				),
			);
			const statuses = answers.map((res: Readonly<{ status: number }>) => res.status);

			expect(statuses.toSorted((a, b) => a - b)).toStrictEqual([200, 409]);
		});

		it('takes no second open date of an entry', async () => {
			const setup = await start();
			const id = await create(setup);

			await expect(
				failureOf(async () =>
					setup.db
						.insert(maintenanceDates)
						.values({ due: '2027-06-30', entryId: id, originalDue: '2027-06-30', state: 'open' }),
				),
			).resolves.toContain('maintenance_dates_open_idx');
		});
	});

	describe('the checks of the database', () => {
		it.each<[string, Partial<NewDate>]>([
			['appointment', { appointmentTime: '09:30' }],
			['outage', { outageFromTime: '09:30' }],
			['outage', { outageUntilDate: '2027-03-21' }],
			['outage', { outageUntilTime: '09:30' }],
			['outage', { outageText: 'Aufzug 1 steht still' }],
		])('refuse an %s without its day: %o', async (name, columns) => {
			const setup = await start();
			const id = await create(setup);

			await expect(failureOf(async () => setOpenDate(setup, id, columns))).resolves.toContain(
				`maintenance_dates_${name}_check`,
			);
		});

		it('refuse an interval of nothing', async () => {
			const setup = await start();
			await create(setup);

			await expect(
				failureOf(async () => setup.db.update(maintenanceEntries).set({ intervalCount: 0 })),
			).resolves.toContain('maintenance_entries_interval_count_check');
		});
	});

	describe('ending and resuming', () => {
		it.each([
			['before the due date', '2027-03-30T09:00:00.000Z'],
			['on the due date, late in the evening', '2027-03-31T21:59:00.000Z'],
		])('removes the open date %s', async (_case, time) => {
			const setup = await start();
			const id = await create(setup);
			setup.setTime(time);

			const entry = await change(setup, ['post', `/${id}/end`], { revision: 1 });

			expect(entry).toMatchObject({ dates: [], endedAt: time, revision: 2 });
			expect(entry.history.map(({ kind }) => kind)).toStrictEqual(['ended', 'created']);
		});

		it('takes the day from the clock in Berlin, not in UTC', async () => {
			const setup = await start();
			const id = await create(setup);
			// Half past midnight on 1 April in Berlin.
			setup.setTime('2027-03-31T22:30:00.000Z');

			const entry = await change(setup, ['post', `/${id}/end`], { revision: 1 });

			expect(datesOf(entry)).toStrictEqual([['not_done', '2027-03-31']]);
		});

		it('logs an overdue date and those skipped before today as not done', async () => {
			const setup = await start();
			const id = await create(setup);
			setup.setTime('2027-09-30T09:00:00.000Z');

			const entry = await change(setup, ['post', `/${id}/end`], { revision: 1 });

			expect(datesOf(entry)).toStrictEqual([
				['not_done', '2027-06-30'],
				['not_done', '2027-03-31'],
			]);

			const first = entry.dates[1].id;
			const rows = await setup.db
				.select({
					closedAt: maintenanceDates.closedAt,
					closedBy: maintenanceDates.closedBy,
					createdBy: maintenanceDates.createdByDateId,
				})
				.from(maintenanceDates)
				.orderBy(maintenanceDates.due);
			const closed = { closedAt: new Date('2027-09-30T09:00:00.000Z'), closedBy: setup.board.id };

			expect(rows).toStrictEqual([
				{ ...closed, createdBy: null },
				{ ...closed, createdBy: first },
			]);
		});

		it('goes by the original date, so that moving one hides nothing', async () => {
			const setup = await start();
			const later = await create(setup);
			await setOpenDate(setup, later, { due: '2027-07-15' });
			const earlier = await create(setup);
			await setOpenDate(setup, earlier, { due: '2027-03-01' });

			setup.setTime('2027-03-10T09:00:00.000Z');
			const notYet = await change(setup, ['post', `/${earlier}/end`], { revision: 1 });
			setup.setTime('2027-07-01T09:00:00.000Z');
			const passed = await change(setup, ['post', `/${later}/end`], { revision: 1 });

			expect(notYet.dates).toStrictEqual([]);
			expect(passed.dates).toMatchObject([
				{ due: '2027-07-15', originalDue: '2027-03-31', state: 'not_done' },
				{ due: '2027-06-30', originalDue: '2027-06-30', state: 'not_done' },
			]);
		});

		it('changes nothing in an entry that has ended already', async () => {
			const setup = await start();
			const id = await create(setup);
			await change(setup, ['post', `/${id}/end`], { revision: 1 });
			setup.setTime('2027-02-01T09:00:00.000Z');

			const entry = await change(setup, ['post', `/${id}/end`], { revision: 2 });

			expect(entry.endedAt).toBe(NOW.toISOString());
			expect(entry.history).toHaveLength(2);
		});

		it('resumes with a new date, which starts the rhythm, and keeps the log', async () => {
			const setup = await start();
			const id = await create(setup);
			setup.setTime('2027-04-10T09:00:00.000Z');
			await change(setup, ['post', `/${id}/end`], { revision: 1 });

			const entry = await change(setup, ['post', `/${id}/resume`], {
				due: '2027-05-15',
				revision: 2,
			});

			expect(entry).toMatchObject({ endedAt: null, revision: 3, rhythmStart: '2027-05-15' });
			expect(datesOf(entry)).toStrictEqual([
				['open', '2027-05-15'],
				['not_done', '2027-03-31'],
			]);
			expect(entry.history.map(({ kind }) => kind)).toStrictEqual(['resumed', 'ended', 'created']);
		});

		it('does not resume an entry in use', async () => {
			const setup = await start();
			const id = await create(setup);
			const before = await read(setup, id);

			const res = await send(setup, ['post', `/${id}/resume`], { due: '2027-05-15', revision: 1 });

			expect(answerOf(res)).toStrictEqual(CHANGED);
			await expect(read(setup, id)).resolves.toStrictEqual(before);
		});
	});

	describe('closing a date', () => {
		it.each([
			{ closedOn: '2027-03-02', next: '2027-03-15', skipped: [] },
			{
				closedOn: '2027-04-20',
				next: '2027-04-26',
				skipped: ['2027-03-15', '2027-03-29', '2027-04-12'],
			},
		])(
			'continues a rhythm that starts at the date moved earlier, closed on $closedOn',
			async ({ closedOn, next, skipped }) => {
				const setup = await start();
				const id = await create(setup);
				await setOpenDate(setup, id, { due: '2027-03-01' });
				await change(setup, ['put', `/${id}`], {
					...fieldsOf({ interval: { count: 2, unit: 'week' } }),
					revision: 1,
				});

				const continuation = await changeEntry(
					setup.db,
					{ entryId: id, revision: 2 },
					async (entryChange) => {
						const [date] = await entryChange.repository.dates(id);
						return closeDate(entryChange, {
							actorId: setup.board.id,
							closedOn,
							date,
							now: NOW,
							outcome: { dropReason: 'Beispiel', state: 'dropped' },
						});
					},
				);
				const { dates } = await read(setup, id);

				expect(continuation).toStrictEqual({ next, skipped });
				expect(dates.map(({ due }) => due).toSorted()).toStrictEqual(['2027-03-01', ...skipped]);
			},
		);
	});

	describe('deleting', () => {
		it('deletes an entry without a log and everything of it, and no other', async () => {
			const setup = await start();
			const id = await create(setup, { responsibleIds: [setup.board.id] });
			const other = await create(setup, { responsibleIds: [setup.board.id] });

			const res = await send(setup, ['delete', `/${id}`], { revision: 1 });

			expect(answerOf(res)).toStrictEqual(DONE);
			expect(answerOf(await get(setup, `/${id}`))).toStrictEqual(NOT_FOUND);

			for (const table of [maintenanceDates, maintenanceEvents, maintenanceResponsible]) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				await expect(setup.db.select().from(table)).resolves.toMatchObject([{ entryId: other }]);
			}
		});

		it('refuses an entry with a log, also once it has ended', async () => {
			const setup = await start();
			const id = await create(setup);
			await addDone(setup, id, [{}]);

			expect(answerOf(await send(setup, ['delete', `/${id}`], { revision: 1 }))).toStrictEqual(
				LOGGED,
			);

			await change(setup, ['post', `/${id}/end`], { revision: 1 });

			expect(answerOf(await send(setup, ['delete', `/${id}`], { revision: 2 }))).toStrictEqual(
				LOGGED,
			);
		});

		it('deletes an ended entry without a log', async () => {
			const setup = await start();
			const id = await create(setup);
			await change(setup, ['post', `/${id}/end`], { revision: 1 });

			expect(answerOf(await send(setup, ['delete', `/${id}`], { revision: 2 }))).toStrictEqual(
				DONE,
			);
		});
	});

	describe('its provider', () => {
		it('refuses one that is archived or gone', async () => {
			const setup = await start();
			const id = await create(setup);
			const archived = await addProvider(setup, 'Alt GmbH', NOW);

			for (const providerId of [archived, randomUUID()]) {
				const changes = withProvider(providerId);
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const created = await send(setup, ['post', ''], { ...BARE, ...changes });
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const updated = await send(setup, ['put', `/${id}`], {
					...fieldsOf(changes),
					revision: 1,
				});

				expect(answerOf(created)).toStrictEqual(NOT_ASSIGNABLE);
				expect(answerOf(updated)).toStrictEqual(NOT_ASSIGNABLE);
			}

			await expect(list(setup)).resolves.toMatchObject([{ id, revision: 1 }]);
		});

		it('keeps one that was archived later', async () => {
			const setup = await start();
			const providerId = await addProvider(setup);
			const id = await create(setup, withProvider(providerId));
			await write(setup.app, setup.board.cookie, [
				'post',
				`${API_PATHS.providers}/${providerId}/archive`,
			]);

			const entry = await change(setup, ['put', `/${id}`], {
				...fieldsOf({ ...withProvider(providerId), name: 'Neuer Name' }),
				revision: 1,
			});

			expect(entry).toMatchObject({
				name: 'Neuer Name',
				provider: { archived: true, id: providerId },
			});
		});
	});

	describe('the responsible people', () => {
		it('offers the active people with the role Beirat by name', async () => {
			const setup = await start();
			const anna = await createUser(setup.app, { name: 'Ärmel Anna' });
			await createUser(setup.app, { deactivated: true, name: 'Bert Weg' });
			await createUser(setup.app, { name: 'Clara Verwaltung', roles: ['property_management'] });
			await createUser(setup.app, { name: 'Dora Admin', roles: ['admin'] });

			const res = await get(setup, '/people');

			expect(maintenancePeopleResponseSchema.parse(res.body)).toStrictEqual({
				people: [
					{ id: anna.id, name: 'Ärmel Anna' },
					{ id: setup.board.id, name: 'Erika Beispiel' },
				],
			});
		});

		it('refuses someone without the role, a deactivated person and an unknown one', async () => {
			const setup = await start();
			const id = await create(setup);
			const management = await createUser(setup.app, { roles: ['property_management'] });
			const gone = await createUser(setup.app, { deactivated: true });

			for (const person of [management.id, gone.id, randomUUID()]) {
				const changes = { responsibleIds: [person] };
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const created = await send(setup, ['post', ''], { ...BARE, ...changes });
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const updated = await send(setup, ['put', `/${id}`], {
					...fieldsOf(changes),
					revision: 1,
				});

				expect(answerOf(created)).toStrictEqual(NOT_ASSIGNABLE);
				expect(answerOf(updated)).toStrictEqual(NOT_ASSIGNABLE);
			}
		});

		it('leaves out someone who lost the role, in every answer', async () => {
			const setup = await start();
			const paula = await createUser(setup.app);
			const id = await create(setup, { responsibleIds: [paula.id] });
			await setup.db.delete(userRoles).where(eq(userRoles.userId, paula.id));

			const [listed] = await list(setup);
			const detail = await read(setup, id);

			expect([listed.responsible, detail.responsible]).toStrictEqual([[], []]);

			const saved = await change(setup, ['put', `/${id}`], { ...fieldsOf(), revision: 1 });

			expect(saved.history.map(({ kind }) => kind)).toStrictEqual(['created']);

			// Nobody on the page took the person away, so they are back with the role.
			await setup.db.insert(userRoles).values({ role: 'board', userId: paula.id });

			await expect(read(setup, id)).resolves.toMatchObject({ responsible: [{ id: paula.id }] });
		});

		it('keeps someone who was deactivated later, and shows it', async () => {
			const setup = await start();
			const paula = await createUser(setup.app, { name: 'Paula Probe' });
			const responsibleIds = [paula.id];
			const id = await create(setup, { responsibleIds });
			await setup.db.update(users).set({ deactivatedAt: NOW }).where(eq(users.id, paula.id));

			const entry = await change(setup, ['put', `/${id}`], {
				...fieldsOf({ responsibleIds }),
				revision: 1,
			});

			expect(entry.responsible).toStrictEqual([
				{ active: false, id: paula.id, name: 'Paula Probe' },
			]);
		});

		it('names no anonymized person in the history', async () => {
			const setup = await start();
			const paula = await signedIn(setup.app, { name: 'Paula Probe', roles: ['board'] });
			const id = await create({ ...setup, board: paula });
			await setup.db
				.update(users)
				.set({ anonymizedAt: NOW, deactivatedAt: NOW })
				.where(eq(users.id, paula.id));

			const { history } = await read(setup, id);

			expect(history).toMatchObject([{ actor: { active: false, id: paula.id, name: null } }]);
		});
	});

	describe('its protection', () => {
		it.each<[string, Role]>([
			['an admin', 'admin'],
			['the property management', 'property_management'],
			['the house staff', 'house_staff'],
		])('refuses %s without the role Beirat on every route', async (_case, role) => {
			const setup = await start();
			const id = await create(setup);
			const other = { ...setup, board: await signedIn(setup.app, { roles: [role] }) };

			for (const path of ['', '/people', `/${id}`]) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await get(other, path))).toStrictEqual(FORBIDDEN);
			}
			for (const { body, route } of writeRoutes(id)) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await send(other, route, body))).toStrictEqual(FORBIDDEN);
			}

			await expect(list(setup)).resolves.toMatchObject([{ id, revision: 1 }]);
		});

		it('refuses a request without a session and a write from another origin', async () => {
			const setup = await start();
			const id = await create(setup);

			for (const path of ['', '/people', `/${id}`]) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const res = await request(setup.app.getHttpServer()).get(`${MAINTENANCE}${path}`);

				expect(answerOf(res)).toStrictEqual(UNAUTHENTICATED);
			}
			for (const { body, route } of writeRoutes(id)) {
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

			await expect(list(setup)).resolves.toMatchObject([{ id, revision: 1 }]);
		});

		it('answers a client error for a malformed or unknown id', async () => {
			const setup = await start();
			const cases = [
				{ answer: INVALID, id: 'abc' },
				{ answer: NOT_FOUND, id: randomUUID() },
			];

			for (const { answer, id } of cases) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await get(setup, `/${id}`))).toStrictEqual(answer);

				for (const { body, route } of writeRoutes(id).slice(1)) {
					// oxlint-disable-next-line no-await-in-loop -- one after another
					expect(answerOf(await send(setup, route, body))).toStrictEqual(answer);
				}
			}
		});

		it('refuses invalid input on every write', async () => {
			const setup = await start();
			const id = await create(setup);
			const invalid = [
				{ name: '  ' },
				{ interval: { count: 1, unit: 'week' } },
				{ interval: { count: 3, unit: 'once' } },
				{ performer: 'provider' },
				{ providerId: randomUUID() },
				{ responsibleIds: [setup.board.id, setup.board.id] },
				{ extra: true },
			];

			for (const changes of invalid) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const created = await send(setup, ['post', ''], { ...BARE, ...changes });
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const updated = await send(setup, ['put', `/${id}`], {
					...fieldsOf(),
					...changes,
					revision: 1,
				});

				expect(answerOf(created)).toStrictEqual(INVALID);
				expect(answerOf(updated)).toStrictEqual(INVALID);
			}

			const others: [Route, object][] = [
				[['post', ''], fieldsOf()],
				[['post', ''], { ...BARE, due: '2027-02-30' }],
				[['put', `/${id}`], fieldsOf()],
				[['post', `/${id}/end`], {}],
				[['post', `/${id}/resume`], { revision: 1 }],
				[['post', `/${id}/resume`], { due: '31.03.2027', revision: 1 }],
				[['delete', `/${id}`], {}],
			];

			for (const [route, body] of others) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await send(setup, route, body))).toStrictEqual(INVALID);
			}

			await expect(list(setup)).resolves.toMatchObject([{ id, revision: 1 }]);
		});

		it('changes nothing in a failing write, and logs and records no text', async () => {
			const setup = await start();
			const id = await create(setup);
			await asOwner(setup.db, async () =>
				setup.db.execute(sql`revoke insert on maintenance_events from wegweiser_app`),
			);
			const logs = captureLogs();
			const changes = { name: 'Geheime Prüfung', note: NOTE, place: 'Geheimer Ort' };

			const statuses = [
				await send(setup, ['post', ''], { ...BARE, ...changes }),
				await send(setup, ['put', `/${id}`], { ...fieldsOf(changes), revision: 1 }),
			].map((res: Readonly<{ status: number }>) => res.status);
			const logged = logs();

			expect(statuses).toStrictEqual([500, 500]);
			expect(logged).toContain('Unexpected error');
			expect(logged).not.toMatch(/Geheim|Schlüssel/u);
			await expect(list(setup)).resolves.toMatchObject([
				{ id, name: BARE.name, note: null, revision: 1 },
			]);

			await asOwner(setup.db, async () =>
				setup.db.execute(sql`grant insert on maintenance_events to wegweiser_app`),
			);
			await change(setup, ['put', `/${id}`], { ...fieldsOf(changes), revision: 1 });
			const events = await setup.db
				.select({ data: maintenanceEvents.data })
				.from(maintenanceEvents);

			expect(events).toStrictEqual([{ data: {} }, { data: { fields: ['name', 'note', 'place'] } }]);
		});
	});

	it('cannot lose its provider: nobody deletes one that an entry names', async () => {
		const setup = await start();
		const providerId = await addProvider(setup);
		const management = await signedIn(setup.app, { roles: ['property_management'] });
		const route: Route = ['delete', `${API_PATHS.providers}/${providerId}`];
		const id = await create(setup, { performer: 'provider', providerId });
		await change(setup, ['post', `/${id}/end`], { revision: 1 });

		for (const { cookie } of [setup.board, management]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			expect(answerOf(await write(setup.app, cookie, route))).toStrictEqual(IN_USE);
		}

		await setup.db.delete(maintenanceEntries);

		expect(answerOf(await write(setup.app, management.cookie, route))).toStrictEqual(DONE);
	});
});
