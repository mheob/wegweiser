/* oxlint-disable typescript/prefer-readonly-parameter-types -- answers and rows are mutable types */
import { randomUUID } from 'node:crypto';

import { type MaintenanceDate, type Role, DATE_STATES } from '@wegweiser/shared';
import { asc, sql } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { maintenanceEvents } from '#/db/schema';
import { asOwner, failureOf } from '#test/db-roles';
import { captureLogs } from '#test/logs';
import {
	type NewDate,
	type Setup,
	change,
	MAINTENANCE,
	NOW,
	read,
	send,
	setOpenDate,
	startMaintenance,
} from '#test/maintenance';
import {
	type Edit,
	APPOINTMENT,
	createWithDate,
	dateOf,
	EXECUTION,
	kindsOf,
	OUTAGE,
} from '#test/maintenance-dates';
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

type State = MaintenanceDate['state'];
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

		it('removes the tick of a done date too when its outage moves to another day', async () => {
			const setup = await start();
			const dateId = await announced(setup, withOutage);
			await change(setup, ['post', `/dates/${dateId}/done`], {
				...EXECUTION,
				next: '2027-06-30',
				revision: 2,
			});

			const entry = await change(setup, ['put', `/dates/${dateId}/outage`], {
				outage: { ...OUTAGE, from: otherDay },
				revision: 3,
			});

			expect(entry.announcementReset).toBe(true);
			expect(dateOf(entry, '2027-03-31')).toMatchObject({ announcedOn: null, state: 'done' });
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
