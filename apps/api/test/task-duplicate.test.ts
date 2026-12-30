import { randomUUID } from 'node:crypto';

import {
	API_PATHS,
	createdResponseSchema,
	type RichText,
	type TaskDetail,
	taskDetailSchema,
} from '@wegweiser/shared';
import { asc, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import { sections, tasks, users } from '#/db/schema';
import { createProject } from '#test/projects';
import { createTestApp, type TestApp } from '#test/test-app';
import { type SignedIn, answerOf, signedIn, write, writeRequest } from '#test/users';

const EVIL_ORIGIN = 'https://evil.example';

/**
 * @param text - One line.
 * @returns It as formatted text.
 */
function richText(text: string): RichText {
	return { content: [{ content: [{ text, type: 'text' }], type: 'paragraph' }], type: 'doc' };
}

const UNAUTHENTICATED = { body: { error: 'unauthenticated' }, status: 401 };
const FORBIDDEN = { body: { error: 'forbidden' }, status: 403 };
const NOT_FOUND = { body: { error: 'not_found' }, status: 404 };
const INVALID = { body: { error: 'invalid_request' }, status: 400 };
const ARCHIVED = { body: { error: 'project_archived' }, status: 409 };

interface Setup {
	readonly app: TestApp;
	readonly admin: SignedIn;
	/** Level `delete`. */
	readonly board: SignedIn;
	/** Level `write`. */
	readonly management: SignedIn;
	/** No access, until an exception gives it. */
	readonly staff: SignedIn;
	readonly id: string;
	/** The first two default sections. */
	readonly first: string;
	readonly second: string;
}

/**
 * @param app - The app under test.
 * @param id - A project.
 * @returns The ids of its sections in order.
 */
async function sectionIds(app: TestApp, id: string): Promise<string[]> {
	const stored = await app
		.get<Db>(DB)
		.select({ id: sections.id })
		.from(sections)
		.where(eq(sections.projectId, id))
		.orderBy(asc(sections.position));
	return stored.map((row) => row.id);
}

/**
 * @param setup - The app.
 * @param name - The name.
 * @param place - Its section or its parent.
 * @returns The new task's id.
 */
async function add(
	setup: Setup,
	name: string,
	place?: { readonly sectionId: string } | { readonly parentId: string },
): Promise<string> {
	const res = await write(setup.app, setup.management.cookie, [
		'post',
		`${API_PATHS.projects}/${setup.id}/tasks`,
	]).send({ name, ...(place ?? { sectionId: setup.first }) });

	expect(res.status).toBe(201);

	return createdResponseSchema.parse(res.body).id;
}

/**
 * @param setup - The app.
 * @param taskId - A task.
 * @param body - The changes.
 */
async function update(setup: Setup, taskId: string, body: object): Promise<void> {
	const res = await write(setup.app, setup.management.cookie, [
		'patch',
		`${API_PATHS.tasks}/${taskId}`,
	]).send(body);

	expect(res.status).toBe(204);
}

/**
 * @param setup - The app.
 * @param taskId - A task.
 * @returns The task.
 */
async function detail(setup: Setup, taskId: string): Promise<TaskDetail> {
	const res = await request(setup.app.getHttpServer())
		.get(`${API_PATHS.tasks}/${taskId}`)
		.set('Cookie', setup.management.cookie);

	expect(res.status).toBe(200);

	return taskDetailSchema.parse(res.body);
}

/**
 * @param taskId - A task.
 * @returns The route that duplicates it.
 */
function duplicatePath(taskId: string): string {
	return `${API_PATHS.tasks}/${taskId}/duplicate`;
}

/**
 * @param setup - The app.
 * @param taskId - A task.
 * @param body - The target.
 * @param as - Who sends it.
 * @returns The answer.
 */
// oxlint-disable-next-line max-params -- which task, where to, and who
async function duplicate(
	setup: Setup,
	taskId: string,
	body: object,
	as: SignedIn = setup.management,
): Promise<request.Response> {
	return write(setup.app, as.cookie, ['post', duplicatePath(taskId)]).send(body);
}

/**
 * @param setup - The app.
 * @param taskId - A task.
 * @param body - The target.
 * @returns The copy.
 */
async function copyOf(setup: Setup, taskId: string, body: object): Promise<TaskDetail> {
	const res = await duplicate(setup, taskId, body);

	expect(res.status).toBe(201);

	return detail(setup, createdResponseSchema.parse(res.body).id);
}

/**
 * @param setup - The app.
 * @param person - Who.
 * @param level - Their exception, or none.
 */
async function setException(
	setup: Setup,
	person: SignedIn,
	level: 'comment' | 'read' | null,
): Promise<void> {
	const res = await write(setup.app, setup.admin.cookie, [
		'put',
		`${API_PATHS.projects}/${setup.id}/rights`,
	]).send({
		people: level === null ? [] : [{ id: person.id, level }],
		roles: { board: 'delete', property_management: 'write' },
	});

	expect(res.status).toBe(204);
}

/**
 * @param task - A task.
 * @param task.children - Its sub-tasks.
 * @returns The names of its sub-tasks in order.
 */
function namesOf({
	children,
}: {
	readonly children: readonly Readonly<{ name: string }>[];
}): string[] {
	return children.map((entry: Readonly<{ name: string }>) => entry.name);
}

/**
 * @param task - A task.
 * @param task.history - Its history.
 * @returns What its history records, oldest first.
 */
function kindsOf({
	history,
}: {
	readonly history: readonly Readonly<{ kind: string }>[];
}): string[] {
	return history.map((entry: Readonly<{ kind: string }>) => entry.kind);
}

/**
 * @param setup - The app.
 * @returns The number of stored tasks and sub-tasks.
 */
async function taskCount(setup: Setup): Promise<number> {
	const stored = await setup.app.get<Db>(DB).select({ id: tasks.id }).from(tasks);
	return stored.length;
}

/**
 * @param setup - The app.
 * @returns The id of a done task with every field set and two sub-tasks, the second one done.
 */
async function checklist(setup: Setup): Promise<string> {
	const id = await add(setup, 'Handwerker beauftragen');
	const offer = await add(setup, 'Angebot holen', { parentId: id });
	const order = await add(setup, 'Auftrag erteilen', { parentId: id });
	await add(setup, 'B', { sectionId: setup.second });
	await update(setup, id, {
		description: richText('Nach Liste'),
		due: '2027-03-01',
		involved: [setup.board.id],
		priority: 'high',
		responsible: [
			{ id: setup.management.id, kind: 'person' },
			{ kind: 'role', role: 'board' },
		],
	});
	await update(setup, offer, {
		description: richText('Drei Stück'),
		due: '2027-02-01',
		involved: [setup.management.id],
		priority: 'low',
		responsible: [{ id: setup.board.id, kind: 'person' }],
	});
	for (const taskId of [order, id]) {
		// oxlint-disable-next-line no-await-in-loop -- one after another
		await write(setup.app, setup.management.cookie, [
			'post',
			`${API_PATHS.tasks}/${taskId}/complete`,
		]).send({});
	}
	return id;
}

describe('duplicating a task', () => {
	let app: TestApp | undefined;

	async function start(): Promise<Setup> {
		app = await createTestApp();
		const admin = await signedIn(app);
		const board = await signedIn(app, { name: 'Erika Beispiel', roles: ['board'] });
		const management = await signedIn(app, {
			name: 'Hans Verwalter',
			roles: ['property_management'],
		});
		const staff = await signedIn(app, { name: 'Paula Probe', roles: ['house_staff'] });
		const id = await createProject(app, admin.cookie, 'Dachsanierung');
		const [first, second] = await sectionIds(app, id);
		return { admin, app, board, first, id, management, second, staff };
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('copies the task, open and without a due date, to the end of the section', async () => {
		const setup = await start();
		const id = await checklist(setup);
		const before = await detail(setup, id);

		const copy = await copyOf(setup, id, { sectionId: setup.second.toUpperCase() });

		expect(copy).toMatchObject({
			completedAt: null,
			completedBy: null,
			description: richText('Nach Liste'),
			due: null,
			involved: before.involved,
			name: 'Handwerker beauftragen',
			parentId: null,
			priority: 'high',
			responsible: before.responsible,
			sectionId: setup.second,
			subtasks: { done: 0, total: 2 },
		});
		expect(kindsOf(copy)).toStrictEqual(['created']);
		await expect(detail(setup, id)).resolves.toStrictEqual(before);

		const stored = await setup.app
			.get<Db>(DB)
			.select({ id: tasks.id, position: tasks.position })
			.from(tasks)
			.where(eq(tasks.sectionId, setup.second))
			.orderBy(asc(tasks.position));

		expect(stored.map((row) => row.position)).toStrictEqual([0, 1]);
		expect(stored).toContainEqual({ id: copy.id, position: 1 });
	});

	it('copies an old plain description as formatted text', async () => {
		const setup = await start();
		const id = await add(setup, 'A');
		await setup.app
			.get<Db>(DB)
			.update(tasks)
			.set({ description: 'Alte Notiz' })
			.where(eq(tasks.id, id));

		const copy = await copyOf(setup, id, { sectionId: setup.first });

		expect(copy.description).toStrictEqual(richText('Alte Notiz'));
	});

	it('copies the sub-tasks in order, open and without due dates', async () => {
		const setup = await start();
		const id = await checklist(setup);

		const copy = await copyOf(setup, id, { sectionId: setup.second });

		expect(namesOf(copy)).toStrictEqual(['Angebot holen', 'Auftrag erteilen']);

		const first = await detail(setup, copy.children[0].id);
		const second = await detail(setup, copy.children[1].id);

		expect(first).toMatchObject({
			completedAt: null,
			description: richText('Drei Stück'),
			due: null,
			parentId: copy.id,
			priority: 'low',
		});
		expect(first.involved).toMatchObject([{ id: setup.management.id }]);
		expect(first.responsible).toMatchObject([{ kind: 'person', person: { id: setup.board.id } }]);
		expect({ ...second, kinds: kindsOf(second) }).toMatchObject({
			completedAt: null,
			due: null,
			kinds: ['created'],
		});
	});

	it('appends the copy of a sub-task to its parent', async () => {
		const setup = await start();
		const parent = await add(setup, 'A');
		const sub = await add(setup, 'Eins', { parentId: parent });
		await add(setup, 'Zwei', { parentId: parent });

		const copy = await copyOf(setup, sub, {});

		expect(copy).toMatchObject({ name: 'Eins', parentId: parent, sectionId: null });

		const after = await detail(setup, parent);

		expect(namesOf(after)).toStrictEqual(['Eins', 'Zwei', 'Eins']);
		expect(after.children[2].id).toBe(copy.id);
	});

	it('leaves off people without access or deactivated', async () => {
		const setup = await start();
		const gone = await signedIn(setup.app, { name: 'Gerd Gast', roles: ['board'] });
		await setException(setup, setup.staff, 'read');
		const id = await add(setup, 'A');
		const sub = await add(setup, 'Eins', { parentId: id });
		const people = {
			involved: [setup.staff.id, gone.id, setup.board.id],
			responsible: [
				{ id: setup.staff.id, kind: 'person' },
				{ id: gone.id, kind: 'person' },
				{ id: setup.board.id, kind: 'person' },
			],
		};
		await update(setup, id, people);
		await update(setup, sub, people);
		await setException(setup, setup.staff, null);
		await setup.app
			.get<Db>(DB)
			.update(users)
			.set({ deactivatedAt: new Date() })
			.where(eq(users.id, gone.id));

		const copy = await copyOf(setup, id, { sectionId: setup.first });
		const child = await detail(setup, copy.children[0].id);

		for (const task of [copy, child]) {
			expect(task.involved).toMatchObject([{ id: setup.board.id }]);
			expect(task.responsible).toMatchObject([{ kind: 'person', person: { id: setup.board.id } }]);
			expect(task.responsible).toHaveLength(1);
		}

		await expect(detail(setup, id)).resolves.toMatchObject({ involved: { length: 3 } });
	});

	it('takes a section for a task only, and only one of its project', async () => {
		const setup = await start();
		const id = await add(setup, 'A');
		const sub = await add(setup, 'Eins', { parentId: id });
		const other = await createProject(setup.app, setup.admin.cookie, 'Garten');
		const [foreign] = await sectionIds(setup.app, other);

		expect(answerOf(await duplicate(setup, id, {}))).toStrictEqual(INVALID);
		expect(answerOf(await duplicate(setup, sub, { sectionId: setup.first }))).toStrictEqual(
			INVALID,
		);
		expect(answerOf(await duplicate(setup, id, { sectionId: 'abc' }))).toStrictEqual(INVALID);
		expect(
			answerOf(await duplicate(setup, id, { name: 'Neu', sectionId: setup.first })),
		).toStrictEqual(INVALID);

		for (const sectionId of [foreign, randomUUID()]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			expect(answerOf(await duplicate(setup, id, { sectionId }))).toStrictEqual(NOT_FOUND);
		}

		await expect(taskCount(setup)).resolves.toBe(2);
	});

	it('needs write, and hides the task from those without access', async () => {
		const setup = await start();
		const id = await add(setup, 'A');
		const body = { sectionId: setup.first };

		expect(answerOf(await duplicate(setup, id, body, setup.staff))).toStrictEqual(NOT_FOUND);

		const unknown = randomUUID();

		expect(answerOf(await duplicate(setup, unknown, body))).toStrictEqual(NOT_FOUND);

		for (const level of ['read', 'comment'] as const) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			await setException(setup, setup.staff, level);

			// oxlint-disable-next-line no-await-in-loop -- one after another
			expect(answerOf(await duplicate(setup, id, body, setup.staff))).toStrictEqual(FORBIDDEN);
		}

		await expect(taskCount(setup)).resolves.toBe(1);
	});

	it('refuses an archived project, no session and another origin', async () => {
		const setup = await start();
		const id = await add(setup, 'A');
		const body = { sectionId: setup.first };

		const anonymous = await writeRequest(setup.app, 'post', duplicatePath(id)).send(body);
		const foreign = await write(setup.app, setup.board.cookie, ['post', duplicatePath(id)])
			.set('Origin', EVIL_ORIGIN)
			.send(body);

		expect(answerOf(anonymous)).toStrictEqual(UNAUTHENTICATED);
		expect(answerOf(foreign)).toStrictEqual(FORBIDDEN);

		await write(setup.app, setup.admin.cookie, [
			'post',
			`${API_PATHS.projects}/${setup.id}/archive`,
		]);

		expect(answerOf(await duplicate(setup, id, body, setup.board))).toStrictEqual(ARCHIVED);
		await expect(taskCount(setup)).resolves.toBe(1);
	});
});
