import { PGlite } from '@electric-sql/pglite';
import {
	API_PATHS,
	createdResponseSchema,
	type MyTask,
	myTasksResponseSchema,
} from '@wegweiser/shared';
import { asc, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import { sections, taskAssignees, tasks } from '#/db/schema';
import { createProject } from '#test/projects';
import { createTestApp, type TestApp } from '#test/test-app';
import { type SignedIn, answerOf, signedIn, write } from '#test/users';

const INVALID = { body: { error: 'invalid_request' }, status: 400 };
const DONE_LIMIT = 100;

interface Project {
	readonly id: string;
	readonly section: string;
}

interface Setup {
	readonly app: TestApp;
	readonly admin: SignedIn;
	/** Level `delete`. */
	readonly board: SignedIn;
	/** Level `write`. */
	readonly management: SignedIn;
	/** No access, until an exception gives it. */
	readonly staff: SignedIn;
	readonly roof: Project;
}

const apps: TestApp[] = [];

/**
 * @param app - The app.
 * @param admin - An admin.
 * @param name - The name.
 * @returns A new project and its first section.
 */
async function project(app: TestApp, admin: SignedIn, name: string): Promise<Project> {
	const id = await createProject(app, admin.cookie, name);
	const [first] = await app
		.get<Db>(DB)
		.select({ id: sections.id })
		.from(sections)
		.where(eq(sections.projectId, id))
		.orderBy(asc(sections.position))
		.limit(1);
	return { id, section: first.id };
}

type Listed = Readonly<Pick<MyTask, 'completedAt' | 'level' | 'name' | 'projectName'>>;

/** @returns An app with four people and one project. */
async function start(): Promise<Setup> {
	const app = await createTestApp();
	apps.push(app);
	const admin = await signedIn(app);
	const board = await signedIn(app, { name: 'Erika Beispiel', roles: ['board'] });
	const management = await signedIn(app, {
		name: 'Hanna Verwaltung',
		roles: ['property_management'],
	});
	const staff = await signedIn(app, { name: 'Hugo Haus', roles: ['house_staff'] });
	const roof = await project(app, admin, 'Dach');
	return { admin, app, board, management, roof, staff };
}

interface NewTask {
	readonly in?: Project;
	readonly parentId?: string;
	readonly due?: string;
	readonly priority?: 'high' | 'low' | 'medium';
	readonly responsible?: readonly (SignedIn | 'board' | 'house_staff' | 'property_management')[];
	readonly involved?: readonly SignedIn[];
}

/**
 * Creates a task through the api, as the admin.
 *
 * @param setup - The app.
 * @param name - The name.
 * @param task - Where it goes and what it holds.
 * @returns Its id.
 */
async function add(setup: Setup, name: string, task: NewTask = {}): Promise<string> {
	const { due, involved = [], parentId, priority, responsible = [] } = task;
	const target = task.in ?? setup.roof;
	const res = await write(setup.app, setup.admin.cookie, [
		'post',
		`${API_PATHS.projects}/${target.id}/tasks`,
	]).send({ name, ...(parentId === undefined ? { sectionId: target.section } : { parentId }) });

	expect(res.status).toBe(201);

	const { id } = createdResponseSchema.parse(res.body);
	const changed = await write(setup.app, setup.admin.cookie, [
		'patch',
		`${API_PATHS.tasks}/${id}`,
	]).send({
		due,
		involved: involved.map((person) => person.id),
		priority,
		responsible: responsible.map((entry) =>
			typeof entry === 'string' ? { kind: 'role', role: entry } : { id: entry.id, kind: 'person' },
		),
	});

	expect(changed.status).toBe(204);

	return id;
}

/**
 * @param setup - The app.
 * @param taskId - A task to complete.
 */
async function complete(setup: Setup, taskId: string): Promise<void> {
	const res = await write(setup.app, setup.admin.cookie, [
		'post',
		`${API_PATHS.tasks}/${taskId}/complete`,
	]).send({});

	expect(res.status).toBe(204);
}

/**
 * @param setup - The app.
 * @param person - Who gets an exception on the roof project, or loses it.
 * @param level - The exception, or none.
 */
async function setException(
	setup: Setup,
	person: SignedIn,
	level: 'comment' | null,
): Promise<void> {
	const res = await write(setup.app, setup.admin.cookie, [
		'put',
		`${API_PATHS.projects}/${setup.roof.id}/rights`,
	]).send({
		people: level === null ? [] : [{ id: person.id, level }],
		roles: { board: 'delete', property_management: 'write' },
	});

	expect(res.status).toBe(204);
}

/**
 * @param setup - The app.
 * @param person - Who asks.
 * @param query - The query string.
 * @returns The answer.
 */
async function get(setup: Setup, person: SignedIn, query = ''): Promise<request.Response> {
	return request(setup.app.getHttpServer())
		.get(`${API_PATHS.myTasks}${query}`)
		.set('Cookie', person.cookie);
}

/**
 * @param setup - The app.
 * @param person - Who asks.
 * @param query - The query string.
 * @returns Their tasks.
 */
async function mine(setup: Setup, person: SignedIn, query = ''): Promise<MyTask[]> {
	const res = await get(setup, person, query);

	expect(res.status).toBe(200);

	return myTasksResponseSchema.parse(res.body).tasks;
}

/**
 * @param list - Tasks.
 * @returns The person's level for each, in order.
 */
function levelsOf(list: readonly Listed[]): string[] {
	return list.map((task: Listed) => task.level);
}

/**
 * @param app - The app.
 * @returns The PGlite instance under its database.
 * @throws {TypeError} For another database.
 */
function clientOf(app: TestApp): PGlite {
	const db = app.get<Db>(DB);
	if ('$client' in db && db.$client instanceof PGlite) return db.$client;
	throw new TypeError('The test database is no PGlite');
}

/**
 * @param list - Tasks.
 * @returns Their names in order.
 */
function namesOf(list: readonly Readonly<{ name: string }>[]): string[] {
	return list.map((task) => task.name);
}

/**
 * @param index - A task of the limit test.
 * @returns Up to `DONE_LIMIT` a time of completion, one minute after the one before; then none.
 */
function completedAt(index: number): Date | null {
	return index > DONE_LIMIT ? null : new Date(Date.UTC(2026, 0, 1, 0, index));
}

describe('my tasks', () => {
	afterEach(async () => {
		await Promise.all(apps.splice(0).map(async (app) => app.close()));
	});

	it('refuses a request without a session', async () => {
		const setup = await start();

		const res = await request(setup.app.getHttpServer()).get(API_PATHS.myTasks);

		expect(answerOf(res)).toStrictEqual({ body: { error: 'unauthenticated' }, status: 401 });
	});

	it('lists tasks and sub-tasks of the person by name or through a role', async () => {
		const setup = await start();
		const parent = await add(setup, 'Angebot', { responsible: [setup.management] });
		await add(setup, 'Rückfrage', {
			parentId: parent,
			responsible: ['property_management'],
		});
		await add(setup, 'Beschluss', { responsible: ['board'] });
		await add(setup, 'Frei');

		const list = await mine(setup, setup.management);

		expect(namesOf(list)).toStrictEqual(['Angebot', 'Rückfrage']);
		expect(list[0]).toMatchObject({
			level: 'write',
			parentId: null,
			parentName: null,
			projectId: setup.roof.id,
			projectName: 'Dach',
			responsible: [
				{
					kind: 'person',
					person: { active: true, id: setup.management.id, name: 'Hanna Verwaltung' },
				},
			],
			sectionId: setup.roof.section,
			subtasks: { done: 0, total: 1 },
		});
		expect(list[1]).toMatchObject({
			parentId: parent,
			parentName: 'Angebot',
			sectionId: null,
			subtasks: { done: 0, total: 0 },
		});
		expect(namesOf(await mine(setup, setup.board))).toStrictEqual(['Beschluss']);
	});

	it('names the level of the person, the admin included', async () => {
		const setup = await start();
		await add(setup, 'Prüfen', { responsible: [setup.admin, setup.board] });
		await setException(setup, setup.staff, 'comment');
		await add(setup, 'Kehren', { responsible: ['house_staff'] });

		const lists = await Promise.all(
			[setup.admin, setup.board, setup.staff].map(async (person) => mine(setup, person)),
		);

		expect(lists.map((list: readonly Listed[]) => levelsOf(list))).toStrictEqual([
			['manage'],
			['delete'],
			['comment'],
		]);
	});

	it('adds the tasks the person is involved in only with involved=true', async () => {
		const setup = await start();
		await add(setup, 'Eigene', { responsible: [setup.board] });
		await add(setup, 'Beteiligt', { involved: [setup.board] });

		expect(namesOf(await mine(setup, setup.board))).toStrictEqual(['Eigene']);
		expect(namesOf(await mine(setup, setup.board, '?involved=true'))).toStrictEqual([
			'Beteiligt',
			'Eigene',
		]);
	});

	it('adds done tasks only with done=true', async () => {
		const setup = await start();
		const parent = await add(setup, 'Offen', { responsible: [setup.board] });
		const child = await add(setup, 'Erledigt', {
			parentId: parent,
			responsible: [setup.board],
		});
		await complete(setup, child);

		const open = await mine(setup, setup.board);

		expect(namesOf(open)).toStrictEqual(['Offen']);
		expect(open[0].subtasks).toStrictEqual({ done: 1, total: 1 });
		expect(namesOf(await mine(setup, setup.board, '?done=true'))).toStrictEqual([
			'Offen',
			'Erledigt',
		]);
	});

	it.each(['?done=false', '?done=1', '?done=', '?involved=TRUE', '?involved=true&involved=true'])(
		'refuses %s',
		async (query) => {
			const setup = await start();

			expect(answerOf(await get(setup, setup.board, query))).toStrictEqual(INVALID);
		},
	);

	it('shows nothing from a project without access, also while the person is on the task', async () => {
		const setup = await start();
		await setException(setup, setup.staff, 'comment');
		const parent = await add(setup, 'Geheim', {
			involved: [setup.staff],
			responsible: [setup.staff],
		});
		const child = await add(setup, 'Auch geheim', {
			parentId: parent,
			responsible: ['house_staff'],
		});
		await complete(setup, child);

		await expect(mine(setup, setup.staff, '?involved=true&done=true')).resolves.toHaveLength(2);

		await setException(setup, setup.staff, null);

		const res = await get(setup, setup.staff, '?involved=true&done=true');

		expect(answerOf(res)).toStrictEqual({ body: { tasks: [] }, status: 200 });
	});

	it('shows nothing from an archived project', async () => {
		const setup = await start();
		const garden = await project(setup.app, setup.admin, 'Garten');
		await add(setup, 'Dachrinne', { involved: [setup.board], responsible: [setup.board] });
		await add(setup, 'Hecke', { in: garden, responsible: [setup.board] });
		const res = await write(setup.app, setup.admin.cookie, [
			'post',
			`${API_PATHS.projects}/${setup.roof.id}/archive`,
		]).send({});

		expect(res.status).toBe(204);

		const list = await mine(setup, setup.board, '?involved=true&done=true');

		expect(list.map((task: Listed) => [task.projectName, task.name])).toStrictEqual([
			['Garten', 'Hecke'],
		]);
	});

	it('orders open tasks by due date, priority and name, then done ones, newest first', async () => {
		const setup = await start();
		const responsible = [setup.board];
		const first = await add(setup, 'Zuerst erledigt', { due: '2026-01-01', responsible });
		const last = await add(setup, 'Zuletzt erledigt', { responsible });
		await add(setup, 'Ohne Datum, hoch', { priority: 'high', responsible });
		await add(setup, 'Spät', { due: '2027-03-01', priority: 'high', responsible });
		await add(setup, 'Zaun', { due: '2027-02-01', responsible });
		await add(setup, 'Ärger', { due: '2027-02-01', responsible });
		await add(setup, 'Niedrig', { due: '2027-02-01', priority: 'low', responsible });
		await add(setup, 'Mittel', { due: '2027-02-01', priority: 'medium', responsible });
		await add(setup, 'Hoch', { due: '2027-02-01', priority: 'high', responsible });
		await add(setup, 'Ohne Datum', { responsible });
		await complete(setup, first);
		await complete(setup, last);

		expect(namesOf(await mine(setup, setup.board, '?done=true'))).toStrictEqual([
			'Hoch',
			'Mittel',
			'Niedrig',
			'Ärger',
			'Zaun',
			'Spät',
			'Ohne Datum, hoch',
			'Ohne Datum',
			'Zuletzt erledigt',
			'Zuerst erledigt',
		]);
	});

	it('limits the done tasks, not the open ones, to the newest 100', async () => {
		const setup = await start();
		const db = setup.app.get<Db>(DB);
		const rows = await db
			.insert(tasks)
			.values(
				Array.from({ length: 2 * (DONE_LIMIT + 1) }, (_, index) => ({
					completedAt: completedAt(index),
					createdBy: setup.admin.id,
					name: `Aufgabe ${String(index)}`,
					position: index,
					projectId: setup.roof.id,
					sectionId: setup.roof.section,
				})),
			)
			.returning({ id: tasks.id });
		await db
			.insert(taskAssignees)
			.values(rows.map(({ id }) => ({ taskId: id, userId: setup.board.id })));

		const list = await mine(setup, setup.board, '?done=true');
		const done = list.filter((task: Listed) => task.completedAt !== null);

		expect(list).toHaveLength(2 * DONE_LIMIT + 1);
		expect(done).toHaveLength(DONE_LIMIT);
		expect(done[0].name).toBe(`Aufgabe ${String(DONE_LIMIT)}`);
		expect(namesOf(done)).not.toContain('Aufgabe 0');
	});

	it('asks the database no more often for more tasks and projects', async () => {
		const setup = await start();
		const queries = vi.spyOn(clientOf(setup.app), 'query');
		const count = async (): Promise<number> => {
			queries.mockClear();
			await mine(setup, setup.board, '?involved=true&done=true');
			return queries.mock.calls.length;
		};
		await add(setup, 'Eins', { responsible: [setup.board] });
		const one = await count();
		const garden = await project(setup.app, setup.admin, 'Garten');
		const parent = await add(setup, 'Zwei', { in: garden, responsible: ['board'] });
		await add(setup, 'Drei', { in: garden, involved: [setup.board], parentId: parent });

		await expect(count()).resolves.toBe(one);
		expect(one).toBeGreaterThan(0);
	});
});
