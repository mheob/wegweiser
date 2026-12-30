import { randomUUID } from 'node:crypto';

import {
	API_PATHS,
	createdResponseSchema,
	projectDetailSchema,
	projectHistoryResponseSchema,
	projectListResponseSchema,
	type PersonRef,
	type RichText,
	type TaskDetail,
	taskDetailSchema,
} from '@wegweiser/shared';
import { asc, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import { sections, taskEvents, tasks } from '#/db/schema';
import { createUsersRepository } from '#/db/users-repository';
import { createProject } from '#test/projects';
import { createTestApp, type TestApp } from '#test/test-app';
import { type Route, type SignedIn, answerOf, signedIn, write, writeRequest } from '#test/users';

const EVIL_ORIGIN = 'https://evil.example';

/**
 * @param lines - One paragraph each; an empty one stays empty.
 * @returns The formatted text of these lines.
 */
function richText(...lines: readonly string[]): RichText {
	return {
		content: lines.map((text) =>
			text === ''
				? { type: 'paragraph' }
				: { content: [{ text, type: 'text' }], type: 'paragraph' },
		),
		type: 'doc',
	};
}

const UNAUTHENTICATED = { body: { error: 'unauthenticated' }, status: 401 };
const FORBIDDEN = { body: { error: 'forbidden' }, status: 403 };
const NOT_FOUND = { body: { error: 'not_found' }, status: 404 };
const INVALID = { body: { error: 'invalid_request' }, status: 400 };
const ARCHIVED = { body: { error: 'project_archived' }, status: 409 };
const NOT_ASSIGNABLE = { body: { error: 'not_assignable' }, status: 409 };

type Event = Readonly<TaskDetail['history'][number]>;
type Named = Readonly<{ name: string }>;

interface Setup {
	readonly app: TestApp;
	readonly admin: SignedIn;
	/** Level `delete`. */
	readonly board: SignedIn;
	/** Level `write`. */
	readonly management: SignedIn;
	/** No access. */
	readonly staff: SignedIn;
	readonly id: string;
	/** The ids of the three default sections in order. */
	readonly first: string;
	readonly second: string;
	readonly third: string;
}

/**
 * @param href - An address.
 * @returns Formatted text with a link to it.
 */
function linked(href: string): object {
	return {
		content: [
			{
				content: [{ marks: [{ attrs: { href }, type: 'link' }], text: 'x', type: 'text' }],
				type: 'paragraph',
			},
		],
		type: 'doc',
	};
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
 * @param body - The task.
 * @param as - Who sends it.
 * @returns The answer.
 */
async function post(
	setup: Setup,
	body: object,
	as: SignedIn = setup.management,
): Promise<request.Response> {
	return write(setup.app, as.cookie, ['post', `${API_PATHS.projects}/${setup.id}/tasks`]).send(
		body,
	);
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
	const res = await post(setup, { name, ...(place ?? { sectionId: setup.first }) });

	expect(res.status).toBe(201);

	return createdResponseSchema.parse(res.body).id;
}

/**
 * @param setup - The app.
 * @param taskId - A task.
 * @param as - Who reads.
 * @returns The answer.
 */
async function read(
	setup: Setup,
	taskId: string,
	as: SignedIn = setup.management,
): Promise<request.Response> {
	return request(setup.app.getHttpServer())
		.get(`${API_PATHS.tasks}/${taskId}`)
		.set('Cookie', as.cookie);
}

/**
 * @param setup - The app.
 * @param taskId - A task.
 * @returns The task.
 */
async function detail(setup: Setup, taskId: string): Promise<TaskDetail> {
	const res = await read(setup, taskId);

	expect(res.status).toBe(200);

	return taskDetailSchema.parse(res.body);
}

/**
 * @param setup - The app.
 * @param taskId - A task.
 * @param body - The changes.
 * @returns The answer to the property management.
 */
async function update(setup: Setup, taskId: string, body: object): Promise<request.Response> {
	return write(setup.app, setup.management.cookie, ['patch', `${API_PATHS.tasks}/${taskId}`]).send(
		body,
	);
}

/**
 * @param setup - The app.
 * @param taskId - A task.
 * @param action - `complete`, `reopen` or `move`.
 * @param body - The body.
 * @returns The answer to the property management.
 */
// oxlint-disable-next-line max-params -- which task, what, and the body
async function act(
	setup: Setup,
	taskId: string,
	action: 'complete' | 'move' | 'reopen',
	body: object = {},
): Promise<request.Response> {
	return write(setup.app, setup.management.cookie, [
		'post',
		`${API_PATHS.tasks}/${taskId}/${action}`,
	]).send(body);
}

/**
 * @param setup - The app.
 * @param taskId - A task.
 * @param as - Who deletes.
 * @returns The answer.
 */
async function remove(
	setup: Setup,
	taskId: string,
	as: SignedIn = setup.board,
): Promise<request.Response> {
	return write(setup.app, as.cookie, ['delete', `${API_PATHS.tasks}/${taskId}`]);
}

/**
 * @param setup - The app.
 * @returns The project as the property management sees it.
 */
async function project(setup: Setup): Promise<ReturnType<typeof projectDetailSchema.parse>> {
	const res = await request(setup.app.getHttpServer())
		.get(`${API_PATHS.projects}/${setup.id}`)
		.set('Cookie', setup.management.cookie);
	return projectDetailSchema.parse(res.body);
}

/** Where a task is stored. */
interface Place {
	readonly name: string;
	readonly sectionId: string | null;
	readonly position: number;
}

/**
 * @param setup - The app.
 * @returns Every task with its place, by name.
 */
async function places(setup: Setup): Promise<Place[]> {
	return setup.app
		.get<Db>(DB)
		.select({ name: tasks.name, position: tasks.position, sectionId: tasks.sectionId })
		.from(tasks)
		.orderBy(asc(tasks.sectionId), asc(tasks.position), asc(tasks.name));
}

/**
 * @param setup - The app.
 * @param sectionId - A section.
 * @returns The names and positions of its tasks.
 */
async function order(setup: Setup, sectionId: string): Promise<[string, number][]> {
	const stored = await places(setup);
	return stored
		.filter((row: Readonly<Place>) => row.sectionId === sectionId)
		.map((row: Readonly<Place>) => [row.name, row.position]);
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
 * @param setup - The app.
 * @param taskId - A task.
 * @returns Every route of one task, with a valid body.
 */
function taskRoutes(setup: Setup, taskId: string): { body: object; route: Route }[] {
	const path = `${API_PATHS.tasks}/${taskId}`;
	return [
		{ body: { name: 'Anders' }, route: ['patch', path] },
		{ body: {}, route: ['post', `${path}/complete`] },
		{ body: {}, route: ['post', `${path}/reopen`] },
		{ body: { index: 0 }, route: ['post', `${path}/move`] },
		{ body: {}, route: ['delete', path] },
	];
}

/**
 * @param setup - The app.
 * @param taskId - A task.
 * @returns Every route that changes tasks.
 */
function writes(setup: Setup, taskId: string): { body: object; route: Route }[] {
	return [
		{
			body: { name: 'Neu', sectionId: setup.first },
			route: ['post', `${API_PATHS.projects}/${setup.id}/tasks`],
		},
		...taskRoutes(setup, taskId),
	];
}

describe('the tasks api', () => {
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
		const [first, second, third] = await sectionIds(app, id);
		return { admin, app, board, first, id, management, second, staff, third };
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('appends a new task to its section and shows it', async () => {
		const setup = await start();
		const a = await add(setup, 'A');
		const b = await add(setup, '  B  ', { sectionId: setup.first.toUpperCase() });

		await expect(order(setup, setup.first)).resolves.toStrictEqual([
			['A', 0],
			['B', 1],
		]);
		await expect(detail(setup, b.toUpperCase())).resolves.toMatchObject({
			archived: false,
			children: [],
			completedAt: null,
			completedBy: null,
			createdBy: { active: true, id: setup.management.id, name: 'Hans Verwalter' },
			description: null,
			due: null,
			history: [{ actor: { id: setup.management.id }, kind: 'created' }],
			id: b,
			involved: [],
			level: 'write',
			name: 'B',
			parentId: null,
			priority: 'none',
			projectId: setup.id,
			responsible: [],
			sectionId: setup.first,
			subtasks: { done: 0, total: 0 },
		});
		expect(a).not.toBe(b);
	});

	it('keeps sub-tasks one level deep, ordered within their parent', async () => {
		const setup = await start();
		const parent = await add(setup, 'A');
		const child = await add(setup, 'A1', { parentId: parent.toUpperCase() });
		await add(setup, 'A2', { parentId: parent });

		expect(answerOf(await post(setup, { name: 'X', parentId: child }))).toStrictEqual(INVALID);

		const { children, subtasks } = await detail(setup, parent);

		expect(subtasks).toStrictEqual({ done: 0, total: 2 });
		expect(children).toMatchObject([
			{ name: 'A1', parentId: parent, sectionId: null },
			{ name: 'A2', parentId: parent, sectionId: null },
		]);
		await expect(detail(setup, child)).resolves.toMatchObject({
			children: [],
			parentId: parent,
			sectionId: null,
		});
	});

	it('takes only a section or a parent of the same project', async () => {
		const setup = await start();
		const other = await createProject(setup.app, setup.admin.cookie, 'Garten');
		const [foreignSection] = await sectionIds(setup.app, other);
		const db = setup.app.get<Db>(DB);
		const [foreign] = await db
			.insert(tasks)
			.values({
				createdBy: setup.admin.id,
				name: 'Fremd',
				position: 0,
				projectId: other,
				sectionId: foreignSection,
			})
			.returning({ id: tasks.id });
		const own = await add(setup, 'A');

		for (const body of [
			{ name: 'X', sectionId: foreignSection },
			{ name: 'X', sectionId: randomUUID() },
			{ name: 'X', parentId: foreign.id },
			{ name: 'X', parentId: randomUUID() },
		]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			expect(answerOf(await post(setup, body))).toStrictEqual(NOT_FOUND);
		}

		expect(
			answerOf(await act(setup, own, 'move', { index: 0, sectionId: foreignSection })),
		).toStrictEqual(NOT_FOUND);
		await expect(db.select().from(tasks)).resolves.toHaveLength(2);
	});

	it('never shows a sub-task of another project stored under a task', async () => {
		const setup = await start();
		const other = await createProject(setup.app, setup.admin.cookie, 'Garten');
		const parent = await add(setup, 'A');
		await setup.app.get<Db>(DB).insert(tasks).values({
			createdBy: setup.admin.id,
			name: 'Fremd',
			parentId: parent,
			position: 0,
			projectId: other,
		});

		await expect(detail(setup, parent)).resolves.toMatchObject({
			children: [],
			subtasks: { done: 0, total: 0 },
		});
	});

	it('changes only the sent fields', async () => {
		const setup = await start();
		const id = await add(setup, 'A');

		await expect(
			update(setup, id, { description: richText('Zeile 1', 'Zeile 2'), priority: 'high' }),
		).resolves.toMatchObject({ status: 204 });
		await expect(update(setup, id, { name: 'B' })).resolves.toMatchObject({ status: 204 });

		const task = await detail(setup, id);

		expect(task).toMatchObject({
			description: richText('Zeile 1', 'Zeile 2'),
			due: null,
			name: 'B',
			priority: 'high',
		});
		// Name, description and priority write no event.
		expect(task.history.map((event: Event) => event.kind)).toStrictEqual(['created']);
	});

	it('reads an old plain description as formatted text, whatever its length', async () => {
		const setup = await start();
		const id = await add(setup, 'A');
		const lines = Array.from({ length: 700 }, (_, index) => `Zeile ${index}`);
		await setup.app
			.get<Db>(DB)
			.update(tasks)
			.set({ description: ['Siehe https://example.org/a.', '', ...lines].join('\r\n') })
			.where(eq(tasks.id, id));

		const { description } = await detail(setup, id);

		expect(description?.content).toHaveLength(702);
		expect(description?.content.slice(0, 2)).toStrictEqual([
			{
				content: [
					{ text: 'Siehe ', type: 'text' },
					{
						marks: [{ attrs: { href: 'https://example.org/a' }, type: 'link' }],
						text: 'https://example.org/a',
						type: 'text',
					},
					{ text: '.', type: 'text' },
				],
				type: 'paragraph',
			},
			{ type: 'paragraph' },
		]);
	});

	it('leaves an old plain description when a change does not name it', async () => {
		const setup = await start();
		const id = await add(setup, 'A');
		await setup.app.get<Db>(DB).update(tasks).set({ description: 'Alt' }).where(eq(tasks.id, id));

		await expect(update(setup, id, { name: 'B' })).resolves.toMatchObject({ status: 204 });

		await expect(detail(setup, id)).resolves.toMatchObject({ description: richText('Alt') });
		await expect(
			setup.app.get<Db>(DB).select({ old: tasks.description }).from(tasks).where(eq(tasks.id, id)),
		).resolves.toStrictEqual([{ old: 'Alt' }]);
	});

	it('stores a description as sent and removes it with null or without text', async () => {
		const setup = await start();
		const id = await add(setup, 'A');
		await setup.app.get<Db>(DB).update(tasks).set({ description: 'Alt' }).where(eq(tasks.id, id));
		const document: RichText = {
			content: [
				{ attrs: { level: 2 }, content: [{ text: 'Angebot', type: 'text' }], type: 'heading' },
				{
					content: [
						{
							marks: [{ type: 'bold' }, { attrs: { href: 'mailto:a@example.org' }, type: 'link' }],
							text: 'Schreiben',
							type: 'text',
						},
					],
					type: 'paragraph',
				},
			],
			type: 'doc',
		};

		for (const [sent, shown] of [
			[document, document],
			[null, null],
			[document, document],
			[richText('', '  '), null],
		] as const) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			await expect(update(setup, id, { description: sent })).resolves.toMatchObject({
				status: 204,
			});
			// oxlint-disable-next-line no-await-in-loop -- one after another
			await expect(detail(setup, id)).resolves.toMatchObject({ description: shown });
		}

		// The old column is emptied, so that nothing of it comes back.
		await expect(
			setup.app.get<Db>(DB).select({ old: tasks.description }).from(tasks).where(eq(tasks.id, id)),
		).resolves.toStrictEqual([{ old: '' }]);
	});

	it('refuses a description that is not allowed formatted text', async () => {
		const setup = await start();
		const id = await add(setup, 'A');
		for (const description of [
			'Nur Text',
			// oxlint-disable-next-line eslint/no-script-url -- an address the schema has to refuse
			linked('javascript:alert(1)'),
			linked('data:text/html,x'),
			{ content: [{ attrs: { src: 'https://example.org/a.png' }, type: 'image' }], type: 'doc' },
			richText('a'.repeat(10_001)),
		]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			expect(answerOf(await update(setup, id, { description }))).toStrictEqual(INVALID);
		}

		await expect(detail(setup, id)).resolves.toMatchObject({ description: null });
	});

	it('writes one event per changed responsible or due', async () => {
		const setup = await start();
		const id = await add(setup, 'A');
		const responsible = [
			{ kind: 'role', role: 'house_staff' },
			{ id: setup.board.id.toUpperCase(), kind: 'person' },
		];

		await update(setup, id, { due: '2027-03-01', involved: [setup.board.id], responsible });
		// The same again, in another order: nothing to record.
		await update(setup, id, { due: '2027-03-01', responsible: responsible.toReversed() });
		await update(setup, id, { due: null });

		const task = await detail(setup, id);
		const board = { active: true, id: setup.board.id, name: 'Erika Beispiel' };

		expect(task.responsible).toStrictEqual([
			{ kind: 'person', person: board },
			{ kind: 'role', role: 'house_staff' },
		]);
		expect(task.involved).toStrictEqual([board]);
		expect(task.history.map(({ due, kind }: Event) => [kind, due])).toStrictEqual([
			['created', undefined],
			['responsible', undefined],
			['due', '2027-03-01'],
			['due', null],
		]);
		await expect(project(setup)).resolves.toMatchObject({
			tasks: [{ responsible: task.responsible }],
		});

		await update(setup, id, { involved: [], responsible: [] });

		await expect(detail(setup, id)).resolves.toMatchObject({ involved: [], responsible: [] });
	});

	it('refuses what the database cannot store', async () => {
		const setup = await start();
		const id = await add(setup, 'A');

		for (const body of [
			{},
			{ due: '0000-01-01' },
			{ name: 'a\u0000b' },
			{ description: richText('a\u0000b') },
		]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			expect(answerOf(await update(setup, id, body))).toStrictEqual(INVALID);
		}

		expect(answerOf(await post(setup, { name: 'a\u0000b', sectionId: setup.first }))).toStrictEqual(
			INVALID,
		);
	});

	it('refuses newly chosen people without access or deactivated', async () => {
		const setup = await start();
		const id = await add(setup, 'A');
		const gone = await signedIn(setup.app, { name: 'Gerd Gegangen', roles: ['board'] });
		await createUsersRepository(setup.app.get<Db>(DB)).setDeactivated(gone.id, new Date());

		for (const personId of [setup.staff.id, gone.id, randomUUID()]) {
			for (const body of [
				{ name: 'B', responsible: [{ id: personId, kind: 'person' }] },
				{ involved: [personId], name: 'B' },
			]) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await update(setup, id, body))).toStrictEqual(NOT_ASSIGNABLE);
			}
		}

		await expect(detail(setup, id)).resolves.toMatchObject({
			involved: [],
			name: 'A',
			responsible: [],
		});
	});

	it('keeps and marks people who lose access, are deactivated or anonymized', async () => {
		const setup = await start();
		const id = await add(setup, 'A');
		const lost = await signedIn(setup.app, { name: 'Lea Leise', roles: ['house_staff'] });
		const gone = await signedIn(setup.app, { name: 'Gerd Gegangen', roles: ['board'] });
		const erased = await signedIn(setup.app, { name: 'Anna Anonym', roles: ['board'] });
		await setException(setup, lost, 'read');
		const ids = [lost.id, gone.id, erased.id];
		const responsible = ids.map((personId) => ({ id: personId, kind: 'person' }));

		await expect(update(setup, id, { involved: ids, responsible })).resolves.toMatchObject({
			status: 204,
		});

		await setException(setup, lost, null);
		const users = createUsersRepository(setup.app.get<Db>(DB));
		await users.setDeactivated(gone.id, new Date());
		await users.setDeactivated(erased.id, new Date());
		await users.anonymize(erased.id, new Date());

		// Another field, and the same people again plus a new one, still save.
		await expect(update(setup, id, { name: 'B' })).resolves.toMatchObject({ status: 204 });
		await expect(
			update(setup, id, {
				involved: [...ids, setup.board.id],
				responsible: [...responsible, { kind: 'role', role: 'board' }],
			}),
		).resolves.toMatchObject({ status: 204 });

		const task = await detail(setup, id);
		const marked = [
			{ active: false, id: erased.id, name: null },
			{ active: false, id: gone.id, name: 'Gerd Gegangen' },
			{ active: false, id: lost.id, name: 'Lea Leise' },
		];

		expect(task.responsible).toStrictEqual([
			...marked.map((person: Readonly<PersonRef>) => ({ kind: 'person', person })),
			{ kind: 'role', role: 'board' },
		]);
		expect(task.involved).toStrictEqual([
			marked[0],
			{ active: true, id: setup.board.id, name: 'Erika Beispiel' },
			marked[1],
			marked[2],
		]);
	});

	it('completes a task, leaving section and sub-tasks alone', async () => {
		const setup = await start();
		const id = await add(setup, 'A');
		const child = await add(setup, 'A1', { parentId: id });

		await expect(act(setup, id, 'complete')).resolves.toMatchObject({ status: 204 });

		// Twice changes nothing.
		await act(setup, id, 'complete');

		const done = await detail(setup, id);

		expect(done.completedAt).not.toBeNull();
		expect(done).toMatchObject({
			completedBy: { id: setup.management.id },
			sectionId: setup.first,
		});
		expect(done.history.map((event: Event) => event.kind)).toStrictEqual(['created', 'completed']);
		await expect(detail(setup, child)).resolves.toMatchObject({ completedAt: null });
	});

	it('reopens a completed task', async () => {
		const setup = await start();
		const id = await add(setup, 'A');
		await act(setup, id, 'complete');

		await expect(act(setup, id, 'reopen')).resolves.toMatchObject({ status: 204 });

		await act(setup, id, 'reopen');

		const open = await detail(setup, id);

		expect(open).toMatchObject({ completedAt: null, completedBy: null });
		expect(open.history.map((event: Event) => event.kind)).toStrictEqual([
			'created',
			'completed',
			'reopened',
		]);
	});

	it('moves within a section and to another one without gaps', async () => {
		const setup = await start();
		const { first, second } = setup;
		const a = await add(setup, 'A');
		await add(setup, 'B');
		const c = await add(setup, 'C');
		await add(setup, 'D', { sectionId: second });

		await expect(act(setup, c, 'move', { index: 0 })).resolves.toMatchObject({ status: 204 });
		await expect(order(setup, first)).resolves.toStrictEqual([
			['C', 0],
			['A', 1],
			['B', 2],
		]);

		// Past the end is the end.
		await act(setup, c, 'move', { index: 99, sectionId: first });

		await expect(order(setup, first)).resolves.toStrictEqual([
			['A', 0],
			['B', 1],
			['C', 2],
		]);

		await act(setup, a, 'move', { index: 99, sectionId: second.toUpperCase() });

		await expect(order(setup, first)).resolves.toStrictEqual([
			['B', 0],
			['C', 1],
		]);
		await expect(order(setup, second)).resolves.toStrictEqual([
			['D', 0],
			['A', 1],
		]);
	});

	it('records no event for a move within its section', async () => {
		const setup = await start();
		await add(setup, 'A');
		const b = await add(setup, 'B');

		await act(setup, b, 'move', { index: 0 });
		await act(setup, b, 'move', { index: 1, sectionId: setup.first });

		const { history } = await detail(setup, b);

		expect(history.map((event: Event) => event.kind)).toStrictEqual(['created']);
	});

	it('moves into the middle of another section', async () => {
		const setup = await start();
		const a = await add(setup, 'A');
		await add(setup, 'B', { sectionId: setup.second });
		await add(setup, 'C', { sectionId: setup.second });

		await expect(
			act(setup, a, 'move', { index: 1, sectionId: setup.second }),
		).resolves.toMatchObject({ status: 204 });

		await expect(order(setup, setup.second)).resolves.toStrictEqual([
			['B', 0],
			['A', 1],
			['C', 2],
		]);
	});

	it('records a move to another section and lists tasks by section and position', async () => {
		const setup = await start();
		const a = await add(setup, 'A');
		await add(setup, 'B');
		await add(setup, 'D', { sectionId: setup.second });

		await act(setup, a, 'move', { index: 99, sectionId: setup.second });

		const { history } = await detail(setup, a);

		expect(history.map((event: Event) => [event.kind, event.section])).toStrictEqual([
			['created', undefined],
			['section', 'In Arbeit'],
		]);

		const listed = await project(setup);

		expect(listed.tasks.map((task: Named) => task.name)).toStrictEqual(['B', 'D', 'A']);
	});

	it('moves a sub-task only within its parent', async () => {
		const setup = await start();
		const parent = await add(setup, 'A');
		await add(setup, 'A1', { parentId: parent });
		const last = await add(setup, 'A2', { parentId: parent });

		expect(
			answerOf(await act(setup, last, 'move', { index: 0, sectionId: setup.first })),
		).toStrictEqual(INVALID);
		await expect(act(setup, last, 'move', { index: 0 })).resolves.toMatchObject({ status: 204 });

		const { children } = await detail(setup, parent);

		expect(children.map((task: Named) => task.name)).toStrictEqual(['A2', 'A1']);
		await expect(places(setup)).resolves.toContainEqual({
			name: 'A1',
			position: 1,
			sectionId: null,
		});
	});

	it('leaves no gaps after two moves at once', async () => {
		const setup = await start();
		const { first, second } = setup;
		const a = await add(setup, 'A');
		const b = await add(setup, 'B');
		await add(setup, 'C');

		const answers = await Promise.all([
			act(setup, a, 'move', { index: 0, sectionId: second }),
			act(setup, b, 'move', { index: 0, sectionId: second }),
		]);

		expect(answers.map((res: Readonly<{ status: number }>) => res.status)).toStrictEqual([
			204, 204,
		]);
		await expect(order(setup, first)).resolves.toStrictEqual([['C', 0]]);

		const moved = await order(setup, second);

		expect(moved.map(([, position]: Readonly<[string, number]>) => position)).toStrictEqual([0, 1]);
		expect(moved.map(([name]: Readonly<[string, number]>) => name).toSorted()).toStrictEqual([
			'A',
			'B',
		]);
	});

	it('deletes a task with its sub-tasks and closes the gap', async () => {
		const setup = await start();
		await add(setup, 'A');
		const b = await add(setup, 'B');
		await add(setup, 'C');
		const child = await add(setup, 'B1', { parentId: b });

		expect(answerOf(await remove(setup, b, setup.management))).toStrictEqual(FORBIDDEN);
		await expect(remove(setup, b)).resolves.toMatchObject({ status: 204 });

		await expect(order(setup, setup.first)).resolves.toStrictEqual([
			['A', 0],
			['C', 1],
		]);
		await expect(places(setup)).resolves.toHaveLength(2);

		for (const gone of [b, child]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			expect(answerOf(await read(setup, gone))).toStrictEqual(NOT_FOUND);

			for (const { body, route } of taskRoutes(setup, gone)) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const res = await write(setup.app, setup.board.cookie, route).send(body);

				expect(answerOf(res)).toStrictEqual(NOT_FOUND);
			}
		}

		expect(answerOf(await post(setup, { name: 'X', parentId: b }))).toStrictEqual(NOT_FOUND);
	});

	it('keeps the name of a deleted task in the project history only', async () => {
		const setup = await start();
		const a = await add(setup, 'A');
		const b = await add(setup, 'B');

		await remove(setup, b);

		const res = await request(setup.app.getHttpServer())
			.get(`${API_PATHS.projects}/${setup.id}/history`)
			.set('Cookie', setup.management.cookie);

		expect(projectHistoryResponseSchema.parse(res.body).entries).toMatchObject([
			{ actor: { id: setup.board.id }, taskName: 'B' },
		]);
		await expect(detail(setup, a)).resolves.toMatchObject({ history: [{ kind: 'created' }] });
	});

	it('deletes a sub-task and closes the gap among its siblings', async () => {
		const setup = await start();
		const parent = await add(setup, 'A');
		const child = await add(setup, 'A1', { parentId: parent });
		await add(setup, 'A2', { parentId: parent });

		await expect(remove(setup, child)).resolves.toMatchObject({ status: 204 });
		await expect(places(setup)).resolves.toContainEqual({
			name: 'A2',
			position: 0,
			sectionId: null,
		});
	});

	it('counts sub-tasks done and every open task', async () => {
		const setup = await start();
		const parent = await add(setup, 'A');
		const child = await add(setup, 'A1', { parentId: parent });
		await add(setup, 'A2', { parentId: parent });
		await add(setup, 'B', { sectionId: setup.second });
		await act(setup, child, 'complete');

		const listed = await project(setup);

		expect(listed.tasks).toMatchObject([
			{ name: 'A', sectionId: setup.first, subtasks: { done: 1, total: 2 } },
			{ name: 'B', sectionId: setup.second, subtasks: { done: 0, total: 0 } },
		]);

		const res = await request(setup.app.getHttpServer())
			.get(API_PATHS.projects)
			.set('Cookie', setup.management.cookie);

		expect(projectListResponseSchema.parse(res.body).projects).toMatchObject([{ openTasks: 3 }]);
	});

	it('lets read and comment see but not change', async () => {
		const setup = await start();
		const id = await add(setup, 'A');

		for (const level of ['read', 'comment'] as const) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			await setException(setup, setup.staff, level);

			// oxlint-disable-next-line no-await-in-loop -- one after another
			const seen = await read(setup, id, setup.staff);

			expect(seen.body).toMatchObject({ level });

			for (const { body, route } of writes(setup, id)) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const res = await write(setup.app, setup.staff.cookie, route).send(body);

				expect(answerOf(res)).toStrictEqual(FORBIDDEN);
			}
		}
	});

	it('answers 404 alike for an unknown task and one of a hidden project', async () => {
		const setup = await start();
		const id = await add(setup, 'A');

		for (const taskId of [id, randomUUID()]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			expect(answerOf(await read(setup, taskId, setup.staff))).toStrictEqual(NOT_FOUND);
		}
		for (const { body, route } of [...writes(setup, id), ...taskRoutes(setup, randomUUID())]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await write(setup.app, setup.staff.cookie, route).send(body);

			expect(answerOf(res)).toStrictEqual(NOT_FOUND);
		}

		expect(answerOf(await read(setup, 'abc'))).toStrictEqual(INVALID);
		await expect(setup.app.get<Db>(DB).select().from(taskEvents)).resolves.toHaveLength(1);
	});

	it('refuses every change of an archived project, which stays readable', async () => {
		const setup = await start();
		const id = await add(setup, 'A');
		await write(setup.app, setup.admin.cookie, [
			'post',
			`${API_PATHS.projects}/${setup.id}/archive`,
		]);

		for (const { body, route } of writes(setup, id)) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await write(setup.app, setup.board.cookie, route).send(body);

			expect(answerOf(res)).toStrictEqual(ARCHIVED);
		}

		await expect(detail(setup, id)).resolves.toMatchObject({ archived: true });
	});

	it('refuses a request without a session and a write from another origin', async () => {
		const setup = await start();
		const id = await add(setup, 'A');
		const before = await places(setup);

		const unread = await request(setup.app.getHttpServer()).get(`${API_PATHS.tasks}/${id}`);

		expect(answerOf(unread)).toStrictEqual(UNAUTHENTICATED);

		for (const { body, route } of writes(setup, id)) {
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

		await expect(places(setup)).resolves.toStrictEqual(before);
	});
});
