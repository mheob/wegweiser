import { randomUUID } from 'node:crypto';

import {
	API_PATHS,
	type ListedProvider,
	type Provider,
	type ProviderInput,
	createdResponseSchema,
	providerListResponseSchema,
	providerSchema,
} from '@wegweiser/shared';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import {
	maintenanceEntries,
	serviceProviderContacts,
	serviceProviderTrades,
	serviceProviders,
} from '#/db/schema';
import { asOwner } from '#test/db-roles';
import { captureLogs } from '#test/logs';
import { createTestApp, type TestApp } from '#test/test-app';
import { type Route, type SignedIn, answerOf, signedIn, write, writeRequest } from '#test/users';

const PROVIDERS = API_PATHS.providers;
const EVIL_ORIGIN = 'https://evil.example';
const NOW = new Date('2027-03-01T09:00:00.000Z');
const LATER = new Date('2027-04-01T09:00:00.000Z');

const UNAUTHENTICATED = { body: { error: 'unauthenticated' }, status: 401 };
const FORBIDDEN = { body: { error: 'forbidden' }, status: 403 };
const NOT_FOUND = { body: { error: 'not_found' }, status: 404 };
const CHANGED = { body: { error: 'provider_changed' }, status: 409 };
const IN_USE = { body: { error: 'provider_in_use' }, status: 409 };
const INVALID = { body: { error: 'invalid_request' }, status: 400 };

/** Every field, with what people type: umlauts, a line break, a phone number with signs. */
const FULL = {
	address: 'Musterstraße 1\n12345 Musterstadt',
	company: 'Müller & Söhne Dächer',
	contacts: [
		{
			email: 'zoe@example.org',
			name: 'Zoë Zimmer',
			phone: '+49 800 5550101',
			role: 'Büro',
		},
		{ email: null, name: 'Anton Ärmel', phone: null, role: null },
	],
	email: 'info@example.org',
	note: 'Ruft zurück.\nNur vormittags.',
	phone: '+49 800 5550102',
	trades: ['Zimmerer', 'Dachdecker'],
} satisfies ProviderInput;

const BARE = {
	address: null,
	company: 'Beispiel GmbH',
	contacts: [],
	email: null,
	note: null,
	phone: null,
	trades: [],
} satisfies ProviderInput;

/** A provider to save, to read only. */
type Input = Readonly<Omit<ProviderInput, 'contacts' | 'trades'>> & {
	readonly contacts: readonly Readonly<ProviderInput['contacts'][number]>[];
	readonly trades: readonly string[];
};

interface Setup {
	readonly app: TestApp;
	readonly board: SignedIn;
	/** Moves the app's time. */
	readonly setTime: (time: Readonly<Date>) => void;
}

/**
 * @param setup - The app.
 * @param path - What follows `/api/providers`.
 * @returns The answer to the board.
 */
async function get(setup: Setup, path = ''): Promise<request.Response> {
	return request(setup.app.getHttpServer())
		.get(`${PROVIDERS}${path}`)
		.set('Cookie', setup.board.cookie);
}

/**
 * @param setup - The app.
 * @param id - The provider.
 * @returns The provider as the board reads it.
 */
async function read(setup: Setup, id: string): Promise<Provider> {
	const res = await get(setup, `/${id}`);

	expect(res.status).toBe(200);

	return providerSchema.parse(res.body);
}

/**
 * @param setup - The app.
 * @returns Every provider as the board reads the list.
 */
async function list(setup: Setup): Promise<ListedProvider[]> {
	const res = await get(setup);

	expect(res.status).toBe(200);

	return providerListResponseSchema.parse(res.body).providers;
}

/**
 * @param setup - The app.
 * @param input - What differs from an empty provider.
 * @returns The new provider's id.
 */
async function create(setup: Setup, input: Partial<Input> = {}): Promise<string> {
	const res = await write(setup.app, setup.board.cookie, ['post', PROVIDERS]).send({
		...BARE,
		...input,
	});

	expect(res.status).toBe(201);

	return createdResponseSchema.parse(res.body).id;
}

/**
 * @param setup - The app.
 * @param id - The provider.
 * @param body - The new state with the revision it is based on.
 * @returns The answer.
 */
async function put(
	setup: Setup,
	id: string,
	body: Input & { readonly revision: number },
): Promise<request.Response> {
	return write(setup.app, setup.board.cookie, ['put', `${PROVIDERS}/${id}`]).send(body);
}

/**
 * @param setup - The app.
 * @param id - The provider.
 * @param action - What to do with it.
 * @returns The answer.
 */
async function act(
	setup: Setup,
	id: string,
	action: 'archive' | 'restore',
): Promise<request.Response> {
	return write(setup.app, setup.board.cookie, ['post', `${PROVIDERS}/${id}/${action}`]);
}

/**
 * @param id - A provider.
 * @returns Every write route, with a valid body.
 */
function writeRoutes(id: string): { body: object; route: Route }[] {
	const path = `${PROVIDERS}/${id}`;
	return [
		{ body: BARE, route: ['post', PROVIDERS] },
		{ body: { ...BARE, revision: 1 }, route: ['put', path] },
		{ body: {}, route: ['post', `${path}/archive`] },
		{ body: {}, route: ['post', `${path}/restore`] },
		{ body: {}, route: ['delete', path] },
	];
}

describe('the providers api', () => {
	let app: TestApp | undefined;

	async function start(): Promise<Setup> {
		let time: Readonly<Date> = NOW;
		app = await createTestApp({ clock: { now: () => new Date(time) } });
		const board = await signedIn(app, { name: 'Erika Beispiel', roles: ['board'] });
		return {
			app,
			board,
			setTime: (next) => {
				time = next;
			},
		};
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('keeps every field and the order of trades and contacts', async () => {
		const setup = await start();
		const id = await create(setup, FULL);

		await expect(read(setup, id)).resolves.toStrictEqual({
			...FULL,
			archivedAt: null,
			id,
			revision: 1,
		});

		const rows = await setup.app.get<Db>(DB).select().from(serviceProviders);

		expect(rows).toMatchObject([{ createdAt: NOW, createdBy: setup.board.id }]);
	});

	it('trims what people type and stores a blank field as null', async () => {
		const setup = await start();
		const id = await create(setup, {
			company: '  Beispiel GmbH ',
			email: ' info@example.org ',
			phone: '   ',
			trades: [' Dachdecker '],
		});

		await expect(read(setup, id)).resolves.toMatchObject({
			company: 'Beispiel GmbH',
			email: 'info@example.org',
			phone: null,
			trades: ['Dachdecker'],
		});
	});

	it('lists full records, archived ones too, by company in German order', async () => {
		const setup = await start();
		const zebra = await create(setup, { company: 'Zebra Bau' });
		const umlaut = await create(setup, { ...FULL, company: 'Ärmel Dächer' });
		const lower = await create(setup, { company: 'beispiel GmbH', trades: ['Maler'] });
		await act(setup, zebra, 'archive');

		const providers = await list(setup);

		expect(providers).toStrictEqual([
			{ ...FULL, archivedAt: null, company: 'Ärmel Dächer', id: umlaut, openTasks: 0, revision: 1 },
			{
				...BARE,
				archivedAt: null,
				company: 'beispiel GmbH',
				id: lower,
				openTasks: 0,
				revision: 1,
				trades: ['Maler'],
			},
			{
				...BARE,
				archivedAt: NOW.toISOString(),
				company: 'Zebra Bau',
				id: zebra,
				openTasks: 0,
				revision: 2,
			},
		]);
	});

	it('takes a second provider with the same company name', async () => {
		const setup = await start();
		await create(setup);
		await create(setup);

		const providers = await list(setup);

		expect(providers).toHaveLength(2);
	});

	it('replaces the whole provider and raises the revision', async () => {
		const setup = await start();
		const id = await create(setup, FULL);
		const next = {
			...BARE,
			company: 'Neue Dächer GmbH',
			contacts: [FULL.contacts[1], FULL.contacts[0]],
			trades: ['Dachdecker', 'Klempner'],
		};

		const res = await put(setup, id, { ...next, revision: 1 });

		expect(res.status).toBe(204);
		await expect(read(setup, id)).resolves.toStrictEqual({
			...next,
			archivedAt: null,
			id,
			revision: 2,
		});
	});

	it('refuses a second save of the same revision and changes nothing', async () => {
		const setup = await start();
		const id = await create(setup, FULL);
		const first = { ...FULL, contacts: [...FULL.contacts, { ...FULL.contacts[1], name: 'Neu' }] };
		await put(setup, id, { ...first, revision: 1 });

		const second = await put(setup, id, { ...BARE, revision: 1 });

		expect(answerOf(second)).toStrictEqual(CHANGED);
		await expect(read(setup, id)).resolves.toStrictEqual({
			...first,
			archivedAt: null,
			id,
			revision: 2,
		});
	});

	// PGlite runs the two transactions one after the other: this proves the revision check, not the lock.
	it('lets only one of two saves at the same time through', async () => {
		const setup = await start();
		const id = await create(setup, FULL);

		const answers = await Promise.all([
			put(setup, id, { ...FULL, company: 'Eins GmbH', revision: 1 }),
			put(setup, id, { ...FULL, company: 'Zwei GmbH', revision: 1 }),
		]);

		const statuses = answers.map((res: Readonly<{ status: number }>) => res.status);

		expect(statuses.toSorted((a, b) => a - b)).toStrictEqual([204, 409]);
		await expect(read(setup, id)).resolves.toMatchObject({ revision: 2 });
	});

	it('takes the spelling of a trade that another provider uses, an archived one too', async () => {
		const setup = await start();
		const other = await create(setup, { trades: ['Dachdecker', 'Sanitär'] });
		await act(setup, other, 'archive');

		const created = await create(setup, {
			// The second one with a decomposed umlaut, as macOS writes it.
			trades: ['Maler', 'SANITÄR'.normalize('NFD'), 'Dachdecker'.toLowerCase()],
		});

		await expect(read(setup, created)).resolves.toMatchObject({
			trades: ['Maler', 'Sanitär', 'Dachdecker'],
		});
	});

	it('lets the only provider with a trade correct its spelling', async () => {
		const setup = await start();
		const id = await create(setup, { trades: ['DACHDECKER'] });

		await put(setup, id, { ...BARE, revision: 1, trades: ['Dachdecker'] });

		await expect(read(setup, id)).resolves.toMatchObject({ trades: ['Dachdecker'] });
	});

	it('corrects the spelling of a shared trade in every provider, archived ones too', async () => {
		const setup = await start();
		const other = await create(setup, { trades: ['Maler', 'DACHDECKER'] });
		const archived = await create(setup, { trades: ['DACHDECKER'] });
		await act(setup, archived, 'archive');
		const unrelated = await create(setup, { trades: ['Klempner'] });
		const edited = await create(setup, { trades: ['Dachdecker'.toLowerCase()] });
		const before = await read(setup, other);

		await put(setup, edited, { ...BARE, revision: 1, trades: ['Dachdecker'] });

		await expect(read(setup, edited)).resolves.toMatchObject({ trades: ['Dachdecker'] });
		await expect(read(setup, other)).resolves.toMatchObject({
			revision: before.revision + 1,
			trades: ['Maler', 'Dachdecker'],
		});
		await expect(read(setup, archived)).resolves.toMatchObject({ trades: ['Dachdecker'] });
		await expect(read(setup, unrelated)).resolves.toMatchObject({ revision: 1 });

		// A form that was open meanwhile cannot bring the old spelling back.
		const stale = await put(setup, other, { ...BARE, revision: 1, trades: ['DACHDECKER'] });

		expect(answerOf(stale)).toStrictEqual(CHANGED);
	});

	it('changes no other provider when a trade is saved as it is or added', async () => {
		const setup = await start();
		const other = await create(setup, { trades: ['Dachdecker'] });
		const edited = await create(setup, { trades: ['Dachdecker'] });

		await put(setup, edited, { ...BARE, revision: 1, trades: ['Dachdecker'] });
		await put(setup, edited, { ...BARE, revision: 2, trades: [] });
		await put(setup, edited, { ...BARE, revision: 3, trades: ['DACHDECKER'] });

		await expect(read(setup, edited)).resolves.toMatchObject({ trades: ['Dachdecker'] });
		await expect(read(setup, other)).resolves.toMatchObject({
			revision: 1,
			trades: ['Dachdecker'],
		});
	});

	it('stores two trades that only the database would take as the same', async () => {
		const setup = await start();
		// A capital I with a dot, whose lower case is not the plain i for `sameName`.
		const trades = ['\u0130T-Service', 'iT-Service'];
		const id = await create(setup, { trades });

		await expect(read(setup, id)).resolves.toMatchObject({ trades });
	});

	it('keeps the first date of a second archive, and the revision', async () => {
		const setup = await start();
		const id = await create(setup);

		const first = await act(setup, id, 'archive');
		setup.setTime(LATER);
		const second = await act(setup, id, 'archive');

		expect([first.status, second.status]).toStrictEqual([204, 204]);
		await expect(read(setup, id)).resolves.toMatchObject({
			archivedAt: NOW.toISOString(),
			revision: 2,
		});
	});

	it('brings a provider back, and starts a new date with the next archive', async () => {
		const setup = await start();
		const id = await create(setup);
		await act(setup, id, 'archive');

		const first = await act(setup, id, 'restore');
		const second = await act(setup, id, 'restore');

		expect([first.status, second.status]).toStrictEqual([204, 204]);
		await expect(read(setup, id)).resolves.toMatchObject({ archivedAt: null, revision: 3 });

		setup.setTime(LATER);
		await act(setup, id, 'archive');

		await expect(read(setup, id)).resolves.toMatchObject({ archivedAt: LATER.toISOString() });
	});

	it('refuses a save based on the state before an archive', async () => {
		const setup = await start();
		const id = await create(setup);
		await act(setup, id, 'archive');

		expect(answerOf(await put(setup, id, { ...BARE, revision: 1 }))).toStrictEqual(CHANGED);
	});

	it('still edits an archived provider, which stays archived', async () => {
		const setup = await start();
		const id = await create(setup, FULL);
		await act(setup, id, 'archive');

		const res = await put(setup, id, { ...FULL, contacts: [], revision: 2 });

		expect(res.status).toBe(204);
		await expect(read(setup, id)).resolves.toMatchObject({
			archivedAt: NOW.toISOString(),
			contacts: [],
			revision: 3,
		});
	});

	it('deletes a provider with its trades and contacts, and no other', async () => {
		const setup = await start();
		const id = await create(setup, FULL);
		const other = await create(setup, { contacts: [FULL.contacts[0]], trades: ['Maler'] });

		const res = await write(setup.app, setup.board.cookie, ['delete', `${PROVIDERS}/${id}`]);

		expect(res.status).toBe(204);
		expect(answerOf(await get(setup, `/${id}`))).toStrictEqual(NOT_FOUND);

		const db = setup.app.get<Db>(DB);

		await expect(db.select().from(serviceProviderTrades)).resolves.toMatchObject([
			{ providerId: other },
		]);
		await expect(db.select().from(serviceProviderContacts)).resolves.toMatchObject([
			{ providerId: other },
		]);
	});

	it('is not deleted when a maintenance entry names it at the last moment', async () => {
		const setup = await start();
		const id = await create(setup);
		const db = setup.app.get<Db>(DB);
		await asOwner(db, async () => {
			await db.execute(
				sql.raw(`create function name_provider() returns trigger language plpgsql as $$ begin
					insert into maintenance_entries
						(name, place, kind, performer, provider_id, interval_unit, rhythm_start,
							report_expected, created_by)
					values ('Wartung', 'Keller', 'maintenance', 'provider', old.id, 'once', '2027-03-31',
						false, old.created_by);
					return old;
				end $$`),
			);
			await db.execute(
				sql.raw(`create trigger name_provider before delete on service_providers
					for each row execute function name_provider()`),
			);
		});
		const logs = captureLogs();

		const res = await write(setup.app, setup.board.cookie, ['delete', `${PROVIDERS}/${id}`]);

		expect(answerOf(res)).toStrictEqual(IN_USE);
		expect(logs()).toBe('');
		await expect(read(setup, id)).resolves.toMatchObject({ id });
		await expect(db.select().from(maintenanceEntries)).resolves.toStrictEqual([]);
	});

	it('changes nothing in a failing write and logs no contact detail', async () => {
		const setup = await start();
		const id = await create(setup, { company: 'Alt GmbH', trades: ['Maler'] });
		const db = setup.app.get<Db>(DB);
		await asOwner(db, async () =>
			db.execute(sql`revoke insert on service_provider_contacts from wegweiser_app`),
		);
		const logs = captureLogs();

		const statuses = [
			await write(setup.app, setup.board.cookie, ['post', PROVIDERS]).send(FULL),
			await put(setup, id, { ...FULL, revision: 1 }),
		].map((res: Readonly<{ status: number }>) => res.status);
		const logged = logs();

		expect(statuses).toStrictEqual([500, 500]);
		expect(logged).toContain('Unexpected error');

		const details = [
			FULL.company,
			FULL.phone,
			'Musterstraße',
			'example.org',
			'Zimmer',
			'Ärmel',
			'555',
			'vormittags',
		];

		for (const detail of details) expect(logged).not.toContain(detail);

		const providers = await list(setup);

		expect(providers).toMatchObject([{ company: 'Alt GmbH', revision: 1, trades: ['Maler'] }]);
	});

	it('is open to the property management too', async () => {
		const setup = await start();
		const management = await signedIn(setup.app, { roles: ['property_management'] });
		const asManagement = { ...setup, board: management };
		const id = await create(asManagement, FULL);

		await expect(read(asManagement, id)).resolves.toMatchObject({ company: FULL.company });
	});

	it('refuses everyone else on every route, an admin without Beirat too', async () => {
		const setup = await start();
		const id = await create(setup, FULL);
		const admin = await signedIn(setup.app);
		const staff = await signedIn(setup.app, { roles: ['house_staff'] });

		for (const { cookie } of [admin, staff]) {
			const other = { ...setup, board: { cookie, id: '' } };

			// oxlint-disable-next-line no-await-in-loop -- one after another
			expect(answerOf(await get(other))).toStrictEqual(FORBIDDEN);
			// oxlint-disable-next-line no-await-in-loop -- one after another
			expect(answerOf(await get(other, `/${id}`))).toStrictEqual(FORBIDDEN);

			for (const { body, route } of writeRoutes(id)) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const res = await write(setup.app, cookie, route).send(body);

				expect(answerOf(res)).toStrictEqual(FORBIDDEN);
			}
		}

		await expect(read(setup, id)).resolves.toMatchObject({ company: FULL.company, revision: 1 });
	});

	it('refuses a request without a session and a write from another origin', async () => {
		const setup = await start();
		const id = await create(setup, FULL);

		for (const path of [PROVIDERS, `${PROVIDERS}/${id}`]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await request(setup.app.getHttpServer()).get(path);

			expect(answerOf(res)).toStrictEqual(UNAUTHENTICATED);
		}
		for (const { body, route } of writeRoutes(id)) {
			const [method, url] = route;
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const anonymous = await writeRequest(setup.app, method, url).send(body);
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const foreign = await write(setup.app, setup.board.cookie, route)
				.set('Origin', EVIL_ORIGIN)
				.send(body);

			expect(answerOf(anonymous)).toStrictEqual(UNAUTHENTICATED);
			expect(answerOf(foreign)).toStrictEqual(FORBIDDEN);
		}

		await expect(read(setup, id)).resolves.toMatchObject({ company: FULL.company, revision: 1 });
	});

	it('answers a client error for a malformed or unknown id', async () => {
		const setup = await start();
		const unknown = randomUUID();

		expect(answerOf(await get(setup, '/abc'))).toStrictEqual(INVALID);
		expect(answerOf(await get(setup, `/${unknown}`))).toStrictEqual(NOT_FOUND);

		const cases = [
			{ answer: INVALID, id: 'abc' },
			{ answer: NOT_FOUND, id: unknown },
		];

		for (const { answer, id } of cases) {
			for (const { body, route } of writeRoutes(id).slice(1)) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const res = await write(setup.app, setup.board.cookie, route).send(body);

				expect(answerOf(res)).toStrictEqual(answer);
			}
		}
	});

	it('refuses invalid input to create and update', async () => {
		const setup = await start();
		const id = await create(setup);
		const invalid = [
			{ ...BARE, company: '  ' },
			{ ...BARE, email: 'info@example' },
			{ ...BARE, contacts: [{ ...FULL.contacts[0], name: '' }] },
			{ ...BARE, trades: ['Maler', 'MALER'] },
			{ ...BARE, extra: true },
		];

		for (const body of invalid) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const created = await write(setup.app, setup.board.cookie, ['post', PROVIDERS]).send(body);
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const updated = await put(setup, id, { ...body, revision: 1 });

			expect(answerOf(created)).toStrictEqual(INVALID);
			expect(answerOf(updated)).toStrictEqual(INVALID);
		}

		const withoutRevision = await write(setup.app, setup.board.cookie, [
			'put',
			`${PROVIDERS}/${id}`,
		]).send(BARE);

		expect(answerOf(withoutRevision)).toStrictEqual(INVALID);
		await expect(read(setup, id)).resolves.toMatchObject({ company: BARE.company, revision: 1 });
	});
});
