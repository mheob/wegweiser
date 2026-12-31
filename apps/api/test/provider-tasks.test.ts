import { randomUUID } from 'node:crypto';

import {
	type AccessLevel,
	API_PATHS,
	type FieldType,
	type ProviderTask,
	providerListResponseSchema,
	providerNamesResponseSchema,
	providerTasksResponseSchema,
	type Role,
} from '@wegweiser/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import {
	customFields,
	customFieldValues,
	projects,
	sections,
	serviceProviders,
	tasks,
} from '#/db/schema';
import { countQueries } from '#test/count-queries';
import { asOwner } from '#test/db-roles';
import { captureLogs } from '#test/logs';
import { createProject } from '#test/projects';
import { createTestApp, type TestApp } from '#test/test-app';
import { type Route, type SignedIn, answerOf, signedIn, write } from '#test/users';

const DONE = { body: {}, status: 204 };
const UNAUTHENTICATED = { body: { error: 'unauthenticated' }, status: 401 };
const FORBIDDEN = { body: { error: 'forbidden' }, status: 403 };
const NOT_FOUND = { body: { error: 'not_found' }, status: 404 };
const INVALID = { body: { error: 'invalid_request' }, status: 400 };
const IN_USE = { body: { error: 'provider_in_use' }, status: 409 };

const EARLIER = new Date('2027-01-01T09:00:00.000Z');
const LATER = new Date('2027-02-01T09:00:00.000Z');
const UNKNOWN = randomUUID();
/** So many that they are not in the order of their random ids by chance. */
const ALIKE = 8;

/** A project with two provider fields. */
interface Project {
	readonly id: string;
	readonly name: string;
	readonly section: string;
	readonly fields: readonly [string, string];
}

interface Setup {
	readonly app: TestApp;
	readonly db: Db;
	readonly admin: SignedIn;
	/** Sees the roof and the garden. */
	readonly board: SignedIn;
	/** Sees the roof only. */
	readonly management: SignedIn;
	/** Sees nothing until an exception gives it. */
	readonly staff: SignedIn;
	readonly roof: Project;
	readonly garden: Project;
	readonly provider: string;
	readonly other: string;
}

interface NewTask {
	readonly completedAt?: Readonly<Date>;
	readonly due?: string;
	readonly parentId?: string;
	/** In the first and in the second provider field. */
	readonly providers?: readonly (string | null)[];
}

const tasksPath = (providerId: string): string => `${API_PATHS.providers}/${providerId}/tasks`;
const namesPath = (projectId: string): string =>
	`${API_PATHS.projects}/${projectId}/provider-names`;

/**
 * @param setup - The app.
 * @param person - Who reads.
 * @param path - The route.
 * @returns The status and the body of the answer.
 */
async function get(
	setup: Setup,
	person: SignedIn,
	path: string,
): Promise<ReturnType<typeof answerOf>> {
	const res = await request(setup.app.getHttpServer()).get(path).set('Cookie', person.cookie);
	return answerOf(res);
}

/**
 * @param setup - The app.
 * @param person - Who reads.
 * @param providerId - The provider.
 * @returns Its tasks as the person sees them.
 */
async function tasksOf(
	setup: Setup,
	person: SignedIn,
	providerId = setup.provider,
): Promise<ProviderTask[]> {
	const res = await get(setup, person, tasksPath(providerId));

	expect(res.status).toBe(200);

	return providerTasksResponseSchema.parse(res.body).tasks;
}

/**
 * @param args - What `tasksOf` takes.
 * @returns The names of the tasks in their order.
 */
async function taskNames(...args: Readonly<Parameters<typeof tasksOf>>): Promise<string[]> {
	const list = await tasksOf(...args);
	return list.map(({ name }: Readonly<ProviderTask>) => name);
}

/**
 * @param setup - The app.
 * @param person - Who reads the list of the providers.
 * @returns The number of open tasks per company.
 */
async function openTasks(setup: Setup, person: SignedIn): Promise<object> {
	const res = await get(setup, person, API_PATHS.providers);
	const { providers } = providerListResponseSchema.parse(res.body);
	return Object.fromEntries(
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the contract types are mutable
		providers.map(({ company, openTasks: open }) => [company, open]),
	);
}

/**
 * @param setup - The app.
 * @param route - The route.
 * @param person - Who sends it.
 * @param body - What to send.
 * @returns The status and the body of the answer.
 */
// oxlint-disable-next-line max-params -- where, who and what
async function send(
	setup: Setup,
	route: Route,
	person: SignedIn,
	body: object = {},
): Promise<unknown> {
	return answerOf(await write(setup.app, person.cookie, route).send(body));
}

/**
 * @param setup - The app.
 * @param providerId - The provider.
 * @returns The answer to the property management, which deletes it.
 */
async function remove(setup: Setup, providerId = setup.provider): Promise<unknown> {
	return send(setup, ['delete', `${API_PATHS.providers}/${providerId}`], setup.management);
}

/**
 * @param setup - The app.
 * @param projectId - A project.
 * @param roles - The level per role.
 * @param staff - The exception of the Hauspersonal, or none.
 */
// oxlint-disable-next-line max-params -- where, and the rights of roles and of a person
async function setRights(
	setup: Pick<Setup, 'admin' | 'app' | 'staff'>,
	projectId: string,
	roles: Readonly<Partial<Record<Role, AccessLevel | null>>>,
	staff: AccessLevel | null = null,
): Promise<void> {
	const people = staff === null ? [] : [{ id: setup.staff.id, level: staff }];
	const route: Route = ['put', `${API_PATHS.projects}/${projectId}/rights`];
	const res = await write(setup.app, setup.admin.cookie, route).send({ people, roles });

	expect(answerOf(res)).toStrictEqual(DONE);
}

/**
 * @param setup - The app.
 * @param project - Where the task goes.
 * @param name - Its name.
 * @param task - What it holds.
 * @returns Its id.
 */
// oxlint-disable-next-line max-params -- where and what
async function add(
	setup: Pick<Setup, 'admin' | 'db'>,
	project: Project,
	name: string,
	task: NewTask = {},
): Promise<string> {
	const { completedAt, due, parentId, providers = [] } = task;
	const place = parentId === undefined ? { sectionId: project.section } : { parentId };
	const [{ id }] = await setup.db
		.insert(tasks)
		.values({
			...place,
			completedAt,
			createdBy: setup.admin.id,
			due,
			name,
			position: 0,
			projectId: project.id,
		})
		.returning({ id: tasks.id });
	const values = providers.flatMap((providerId, index) =>
		providerId === null ? [] : [{ fieldId: project.fields[index], providerId, taskId: id }],
	);
	if (values.length > 0) await setup.db.insert(customFieldValues).values(values);
	return id;
}

/**
 * @param app - The app.
 * @param admin - An admin.
 * @param name - The name.
 * @param type - The type of its two fields.
 * @returns A new project.
 */
// oxlint-disable-next-line max-params -- where, who and what
async function addProject(
	app: TestApp,
	admin: SignedIn,
	name: string,
	type: FieldType = 'provider',
): Promise<Project> {
	const db = app.get<Db>(DB);
	const id = await createProject(app, admin.cookie, name);
	const [section] = await db.select().from(sections).where(eq(sections.projectId, id));
	const [first, second] = await db
		.insert(customFields)
		.values([
			{ name: 'Firma', position: 0, projectId: id, type },
			{ name: 'Vertretung', position: 1, projectId: id, type },
		])
		.returning({ id: customFields.id });
	return { fields: [first.id, second.id], id, name, section: section.id };
}

/**
 * @param db - The database.
 * @param createdBy - Who creates it.
 * @param company - The company.
 * @param archivedAt - When it was archived, or null.
 * @returns The id of the new provider, which has contact details.
 */
// oxlint-disable-next-line max-params -- where, who and what
async function addProvider(
	db: Db,
	createdBy: string,
	company: string,
	archivedAt: Readonly<Date> | null = null,
): Promise<string> {
	const [{ id }] = await db
		.insert(serviceProviders)
		.values({
			archivedAt: archivedAt === null ? null : new Date(archivedAt),
			company,
			createdBy,
			email: 'info@example.org',
			phone: '+49 800 5550100',
		})
		.returning({ id: serviceProviders.id });
	return id;
}

/**
 * @param setup - The app.
 * @param projectId - The project to archive.
 */
async function archive(setup: Setup, projectId: string): Promise<void> {
	await setup.db.update(projects).set({ archivedAt: LATER }).where(eq(projects.id, projectId));
}

/**
 * @param app - The app.
 * @returns Two projects, two providers and people who see different projects.
 */
async function prepare(app: TestApp): Promise<Setup> {
	const db = app.get<Db>(DB);
	const admin = await signedIn(app);
	const board = await signedIn(app, { name: 'Erika Beispiel', roles: ['board'] });
	const management = await signedIn(app, {
		name: 'Hans Verwalter',
		roles: ['property_management'],
	});
	const staff = await signedIn(app, { name: 'Paula Probe', roles: ['house_staff'] });
	const roof = await addProject(app, admin, 'Dach');
	const garden = await addProject(app, admin, 'Garten');
	await setRights({ admin, app, staff }, garden.id, {
		board: 'read',
		property_management: null,
	});
	return {
		admin,
		app,
		board,
		db,
		garden,
		management,
		other: await addProvider(db, board.id, 'Beispiel Bau'),
		provider: await addProvider(db, board.id, 'Muster Dachbau'),
		roof,
		staff,
	};
}

describe('the tasks of a provider', () => {
	let app: TestApp | undefined;
	let setup: Setup;

	beforeEach(async () => {
		app = await createTestApp();
		setup = await prepare(app);
	});

	afterEach(async () => {
		vi.restoreAllMocks();
		await app?.close();
		app = undefined;
	});

	it('lists tasks and sub-tasks with their parent and project', async () => {
		const { provider, roof } = setup;
		const parent = await add(setup, roof, 'Rinne', { due: '2027-03-01', providers: [provider] });
		const child = await add(setup, roof, 'Gerüst', { parentId: parent, providers: [provider] });
		await add(setup, roof, 'Ohne Firma');
		await add(setup, roof, 'Andere Firma', { providers: [setup.other] });
		const shown = {
			completedAt: null,
			projectArchived: false,
			projectId: roof.id,
			projectName: 'Dach',
		};

		// Not parsed: nothing else is in the answer.
		const res = await get(setup, setup.board, tasksPath(provider.toUpperCase()));

		expect(res).toStrictEqual({
			body: {
				tasks: [
					{ ...shown, due: '2027-03-01', id: parent, name: 'Rinne', parentName: null },
					{ ...shown, due: null, id: child, name: 'Gerüst', parentName: 'Rinne' },
				],
			},
			status: 200,
		});
	});

	it('shows and counts only what the person may see', async () => {
		const { board, garden, management, provider, roof } = setup;
		await add(setup, roof, 'Rinne', { providers: [provider] });
		await add(setup, garden, 'Hecke', { due: '2027-03-01', providers: [provider] });

		await expect(taskNames(setup, board)).resolves.toStrictEqual(['Hecke', 'Rinne']);
		await expect(taskNames(setup, management)).resolves.toStrictEqual(['Rinne']);
		await expect(openTasks(setup, board)).resolves.toStrictEqual({
			'Beispiel Bau': 0,
			'Muster Dachbau': 2,
		});
		await expect(openTasks(setup, management)).resolves.toStrictEqual({
			'Beispiel Bau': 0,
			'Muster Dachbau': 1,
		});
	});

	it('shows and counts a project that only a personal exception opens', async () => {
		const { board, garden, management, provider } = setup;
		await add(setup, garden, 'Hecke', { providers: [provider] });
		const route: Route = ['put', `${API_PATHS.projects}/${garden.id}/rights`];
		const res = await write(setup.app, setup.admin.cookie, route).send({
			people: [{ id: management.id, level: 'read' }],
			roles: {},
		});

		expect(answerOf(res)).toStrictEqual(DONE);
		await expect(taskNames(setup, management)).resolves.toStrictEqual(['Hecke']);
		await expect(openTasks(setup, management)).resolves.toMatchObject({ 'Muster Dachbau': 1 });
		await expect(taskNames(setup, board)).resolves.toStrictEqual([]);
	});

	it('lists and counts a task once that names the company twice', async () => {
		const { board, other, provider, roof } = setup;
		await add(setup, roof, 'Rinne', { providers: [provider, provider] });
		await add(setup, roof, 'Ziegel', { due: '2027-03-01', providers: [other, provider] });

		await expect(taskNames(setup, board)).resolves.toStrictEqual(['Ziegel', 'Rinne']);
		await expect(taskNames(setup, board, other)).resolves.toStrictEqual(['Ziegel']);
		await expect(openTasks(setup, board)).resolves.toStrictEqual({
			'Beispiel Bau': 1,
			'Muster Dachbau': 2,
		});
	});

	it('marks the tasks of an archived project and does not count them', async () => {
		const { board, garden, management, provider, roof } = setup;
		await add(setup, roof, 'Rinne', { due: '2027-03-01', providers: [provider] });
		await add(setup, garden, 'Hecke', { providers: [provider] });
		await archive(setup, garden.id);

		await expect(tasksOf(setup, board)).resolves.toMatchObject([
			{ name: 'Rinne', projectArchived: false },
			{ name: 'Hecke', projectArchived: true },
		]);
		await expect(taskNames(setup, management)).resolves.toStrictEqual(['Rinne']);
		await expect(openTasks(setup, board)).resolves.toMatchObject({ 'Muster Dachbau': 1 });
	});

	it('orders open tasks by due date, then done ones, newest first, and counts the open', async () => {
		const { board, provider, roof } = setup;
		const providers = [provider];
		await add(setup, roof, 'Alt', { completedAt: EARLIER, due: '2026-12-01', providers });
		await add(setup, roof, 'Ohne Datum', { providers });
		await add(setup, roof, 'Neu', { completedAt: LATER, providers });
		await add(setup, roof, 'Später', { due: '2027-05-01', providers });
		await add(setup, roof, 'Bald', { due: '2027-03-01', providers });

		await expect(taskNames(setup, board)).resolves.toStrictEqual([
			'Bald',
			'Später',
			'Ohne Datum',
			'Neu',
			'Alt',
		]);
		await expect(openTasks(setup, board)).resolves.toMatchObject({ 'Muster Dachbau': 3 });
	});

	it('keeps a fixed order among tasks that are alike', async () => {
		const { board, provider, roof } = setup;
		const open: string[] = [];
		const done: string[] = [];
		for (let count = 0; count < ALIKE; count += 1) {
			// oxlint-disable-next-line eslint/no-await-in-loop -- one after the other, as people create them
			open.push(await add(setup, roof, 'Rinne', { providers: [provider] }));
			done.push(
				// oxlint-disable-next-line eslint/no-await-in-loop -- as above
				await add(setup, roof, 'Rinne', { completedAt: LATER, providers: [provider] }),
			);
		}

		const list = await tasksOf(setup, board);

		expect(list.map(({ id }: Readonly<ProviderTask>) => id)).toStrictEqual([
			...open.toSorted(),
			...done.toSorted(),
		]);
	});

	it('asks the database no more often for more providers, projects and tasks', async () => {
		const { app: running, board, garden, provider, roof } = setup;
		const list = async (): Promise<unknown> => openTasks(setup, board);
		const detail = async (): Promise<unknown> => tasksOf(setup, board);
		await add(setup, roof, 'Rinne', { providers: [provider] });
		const before = [await countQueries(running, list), await countQueries(running, detail)];
		const third = await addProject(running, setup.admin, 'Keller');
		const more = await addProvider(setup.db, board.id, 'Dritte Firma');
		await add(setup, garden, 'Hecke', { providers: [provider, more] });
		await add(setup, third, 'Pumpe', { providers: [more, provider] });

		const after = [await countQueries(running, list), await countQueries(running, detail)];

		await expect(taskNames(setup, board)).resolves.toHaveLength(3);
		expect(after).toStrictEqual(before);
		expect(Math.min(...before)).toBeGreaterThan(0);
	});

	it('refuses everyone without the permission, and an unknown or malformed id', async () => {
		const { admin, board, provider, roof, staff } = setup;
		await add(setup, roof, 'Rinne', { providers: [provider] });
		const anonymous = await request(setup.app.getHttpServer()).get(tasksPath(provider));

		expect(answerOf(anonymous)).toStrictEqual(UNAUTHENTICATED);
		await expect(get(setup, admin, tasksPath(provider))).resolves.toStrictEqual(FORBIDDEN);
		await expect(get(setup, staff, tasksPath(provider))).resolves.toStrictEqual(FORBIDDEN);
		await expect(get(setup, board, tasksPath(UNKNOWN))).resolves.toStrictEqual(NOT_FOUND);
		await expect(get(setup, board, tasksPath('abc'))).resolves.toStrictEqual(INVALID);
	});

	describe('deleting the provider', () => {
		it('is refused while a task names it, and works after', async () => {
			const { board, provider, roof } = setup;
			const task = await add(setup, roof, 'Rinne', { providers: [provider] });

			await expect(remove(setup)).resolves.toStrictEqual(IN_USE);
			await expect(taskNames(setup, board)).resolves.toStrictEqual(['Rinne']);

			await setup.db.delete(customFieldValues).where(eq(customFieldValues.taskId, task));

			await expect(remove(setup)).resolves.toStrictEqual(DONE);
			await expect(remove(setup)).resolves.toStrictEqual(NOT_FOUND);
		});

		it('is refused alike for a task the person cannot see, a done one too', async () => {
			const { garden, management, provider } = setup;
			await add(setup, garden, 'Hecke', { completedAt: LATER, providers: [provider] });
			await archive(setup, garden.id);

			await expect(taskNames(setup, management)).resolves.toStrictEqual([]);
			await expect(remove(setup)).resolves.toStrictEqual(IN_USE);
		});

		it('takes no notice of other providers in use', async () => {
			await add(setup, setup.roof, 'Rinne', { providers: [setup.other] });

			await expect(remove(setup)).resolves.toStrictEqual(DONE);
		});

		// PGlite has one connection, so a trigger names the provider after the service has looked.
		it('is refused by the foreign key when a task names it at the last moment', async () => {
			const { db, provider, roof } = setup;
			const task = await add(setup, roof, 'Rinne');
			await asOwner(db, async () => {
				await db.execute(
					sql.raw(`create function name_provider() returns trigger language plpgsql as $$ begin
						insert into custom_field_values (task_id, field_id, provider_id)
						values ('${task}', '${roof.fields[0]}', old.id);
						return old;
					end $$`),
				);
				await db.execute(
					sql.raw(`create trigger name_provider before delete on service_providers
						for each row execute function name_provider()`),
				);
			});
			const logs = captureLogs();

			await expect(remove(setup)).resolves.toStrictEqual(IN_USE);
			expect(logs()).toBe('');

			const left = await db
				.select()
				.from(serviceProviders)
				.where(eq(serviceProviders.id, provider));

			expect(left).toHaveLength(1);
		});

		it('leaves archiving and restoring possible', async () => {
			const { board, provider, roof } = setup;
			await add(setup, roof, 'Rinne', { providers: [provider] });
			const path = `${API_PATHS.providers}/${provider}`;

			await expect(send(setup, ['post', `${path}/archive`], board)).resolves.toStrictEqual(DONE);
			await expect(taskNames(setup, board)).resolves.toStrictEqual(['Rinne']);
			await expect(openTasks(setup, board)).resolves.toMatchObject({ 'Muster Dachbau': 1 });
			await expect(send(setup, ['post', `${path}/restore`], board)).resolves.toStrictEqual(DONE);
		});
	});

	describe('the names to choose from', () => {
		it('are id and company of the active ones by name, for anyone with write', async () => {
			const { board, db, other, provider, roof, staff } = setup;
			const umlaut = await addProvider(db, board.id, 'Ärmel Dächer');
			await addProvider(db, board.id, 'Alte Firma', LATER);
			await setRights(setup, roof.id, {}, 'write');

			const res = await get(setup, staff, namesPath(roof.id));

			// Not parsed: no contact detail is in the answer.
			expect(res).toStrictEqual({
				body: {
					providers: [
						{ company: 'Ärmel Dächer', id: umlaut },
						{ company: 'Beispiel Bau', id: other },
						{ company: 'Muster Dachbau', id: provider },
					],
				},
				status: 200,
			});
		});

		it('keep a fixed order among companies of the same name', async () => {
			const { board, db, management, roof } = setup;
			const ids: string[] = [];
			for (let count = 0; count < ALIKE; count += 1) {
				// oxlint-disable-next-line eslint/no-await-in-loop -- one after the other, as people create them
				ids.push(await addProvider(db, board.id, 'Anton Muster'));
			}

			const res = await get(setup, management, namesPath(roof.id));
			const { providers } = providerNamesResponseSchema.parse(res.body);

			expect(providers.slice(0, ALIKE).map(({ id }) => id)).toStrictEqual(ids.toSorted());
		});

		it('are none in a project without a provider field', async () => {
			const { admin, app: running } = setup;
			const plain = await addProject(running, admin, 'Keller', 'text');

			const res = await get(setup, admin, namesPath(plain.id));

			expect(res).toStrictEqual({ body: { providers: [] }, status: 200 });
		});

		it('need write, and hide the project from those without access', async () => {
			const { board, garden, management, roof, staff } = setup;
			const anonymous = await request(setup.app.getHttpServer()).get(namesPath(roof.id));

			expect(answerOf(anonymous)).toStrictEqual(UNAUTHENTICATED);
			// `providers.manage` alone gives nothing: the board has only `read` there.
			await expect(get(setup, board, namesPath(garden.id))).resolves.toStrictEqual(FORBIDDEN);
			await expect(get(setup, management, namesPath(garden.id))).resolves.toStrictEqual(NOT_FOUND);
			await expect(get(setup, staff, namesPath(roof.id))).resolves.toStrictEqual(NOT_FOUND);

			await setRights(setup, roof.id, {}, 'read');

			await expect(get(setup, staff, namesPath(roof.id))).resolves.toStrictEqual(FORBIDDEN);
		});

		it('know no unknown or malformed project', async () => {
			const { board } = setup;

			await expect(get(setup, board, namesPath(UNKNOWN))).resolves.toStrictEqual(NOT_FOUND);
			await expect(get(setup, board, namesPath('abc'))).resolves.toStrictEqual(INVALID);
		});

		it('can still be read in an archived project, like its fields', async () => {
			const { management, roof } = setup;
			await archive(setup, roof.id);

			const res = await get(setup, management, namesPath(roof.id));

			expect(providerNamesResponseSchema.parse(res.body).providers).toHaveLength(2);
		});
	});
});
