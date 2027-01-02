/* oxlint-disable typescript/prefer-readonly-parameter-types -- answers and rows are mutable types */
import {
	API_PATHS,
	type CreateMaintenanceRequest,
	type MaintenanceDetail,
	type MaintenanceInput,
	createdResponseSchema,
	maintenanceDetailSchema,
} from '@wegweiser/shared';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { expect } from 'vite-plus/test';

import type { AppConfig } from '#/config';
import { DB, type Db } from '#/db/client';
import { maintenanceDates } from '#/db/schema';
import type { MailSender } from '#/mail/mail-sender';
import { createTestApp, type TestApp } from '#test/test-app';
import { type Route, type SignedIn, signedIn, write } from '#test/users';

const MAINTENANCE = API_PATHS.maintenance;
const OK = 200;
const CREATED = 201;
const NOW = new Date('2027-01-10T09:00:00.000Z');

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

type NewDate = typeof maintenanceDates.$inferInsert;

/** The app with a board member, at a time the test sets. */
interface Setup {
	readonly app: TestApp;
	readonly db: Db;
	readonly board: SignedIn;
	/** Moves the app's time. */
	readonly setTime: (time: string) => void;
}

type Changes = Readonly<Partial<CreateMaintenanceRequest>>;

/**
 * @param config - What differs from the configuration of the tests, which has no file storage.
 * @param mailSender - What takes the mails. Default: none goes out.
 * @returns The app at `NOW`, with a board member. The caller closes it.
 */
async function startMaintenance(
	config: Partial<AppConfig> = {},
	mailSender?: MailSender,
): Promise<Setup> {
	let time = NOW;
	const app = await createTestApp({ clock: { now: () => new Date(time) }, config, mailSender });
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

	expect(res.status).toBe(OK);

	return maintenanceDetailSchema.parse(res.body);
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

	expect(res.status).toBe(CREATED);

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

	expect(res.status).toBe(OK);

	return maintenanceDetailSchema.parse(res.body);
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
 * @param entry - An entry.
 * @returns Its dates as state and due date.
 */
function datesOf(entry: Readonly<Pick<MaintenanceDetail, 'dates'>>): [string, string][] {
	return entry.dates.map(({ due, state }) => [state, due]);
}

export type { Changes, NewDate, Setup };
export {
	BARE,
	MAINTENANCE,
	NOW,
	change,
	create,
	datesOf,
	fieldsOf,
	get,
	read,
	send,
	setOpenDate,
	startMaintenance,
};
