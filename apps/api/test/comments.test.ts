import { randomUUID } from 'node:crypto';

import {
	type AccessLevel,
	API_PATHS,
	createdResponseSchema,
	myTasksResponseSchema,
	projectDetailSchema,
	type RichText,
	type TaskDetail,
	taskDetailSchema,
} from '@wegweiser/shared';
import { asc, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import { sections, taskComments, taskEvents } from '#/db/schema';
import { createUsersRepository } from '#/db/users-repository';
import { createProject } from '#test/projects';
import { createTestApp, type TestApp } from '#test/test-app';
import { type Route, type SignedIn, answerOf, signedIn, write, writeRequest } from '#test/users';

const EVIL_ORIGIN = 'https://evil.example';

const UNAUTHENTICATED = { body: { error: 'unauthenticated' }, status: 401 };
const FORBIDDEN = { body: { error: 'forbidden' }, status: 403 };
const NOT_FOUND = { body: { error: 'not_found' }, status: 404 };
const INVALID = { body: { error: 'invalid_request' }, status: 400 };
const ARCHIVED = { body: { error: 'project_archived' }, status: 409 };

interface Setup {
	readonly app: TestApp;
	/** Level `manage`. */
	readonly admin: SignedIn;
	/** Level `delete`. */
	readonly board: SignedIn;
	/** Level `write`. */
	readonly management: SignedIn;
	/** No access, until an exception gives it. */
	readonly staff: SignedIn;
	readonly id: string;
	readonly section: string;
	/** A task without comments. */
	readonly task: string;
}

const apps: TestApp[] = [];

/**
 * @param text - What it says.
 * @returns It as formatted text.
 */
function richText(text: string): RichText {
	return { content: [{ content: [{ text, type: 'text' }], type: 'paragraph' }], type: 'doc' };
}

const OTHER_BODY = { body: richText('Anders') };

/**
 * @param setup - The app.
 * @param path - Where.
 * @param as - Who asks.
 * @returns The answer.
 */
async function get(setup: Setup, path: string, as: SignedIn): Promise<request.Response> {
	return request(setup.app.getHttpServer()).get(path).set('Cookie', as.cookie);
}

/**
 * @param setup - The app, without its task.
 * @param name - The name.
 * @returns A new task in the first section.
 */
async function addTask(setup: Omit<Setup, 'task'>, name: string): Promise<string> {
	const res = await write(setup.app, setup.management.cookie, [
		'post',
		`${API_PATHS.projects}/${setup.id}/tasks`,
	]).send({ name, sectionId: setup.section });

	expect(res.status).toBe(201);

	return createdResponseSchema.parse(res.body).id;
}

/** @returns An app with four people, one project and one task. */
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
	const id = await createProject(app, admin.cookie, 'Dach');
	const [first] = await app
		.get<Db>(DB)
		.select({ id: sections.id })
		.from(sections)
		.where(eq(sections.projectId, id))
		.orderBy(asc(sections.position))
		.limit(1);
	const base = { admin, app, board, id, management, section: first.id, staff };
	return { ...base, task: await addTask(base, 'Dachrinne') };
}

/**
 * @param setup - The app.
 * @param level - The exception of the house staff, or none.
 */
async function setException(setup: Setup, level: AccessLevel | null): Promise<void> {
	const res = await write(setup.app, setup.admin.cookie, [
		'put',
		`${API_PATHS.projects}/${setup.id}/rights`,
	]).send({
		people: level === null ? [] : [{ id: setup.staff.id, level }],
		roles: { board: 'delete', property_management: 'write' },
	});

	expect(res.status).toBe(204);
}

/**
 * @param setup - The app.
 */
async function archive(setup: Setup): Promise<void> {
	const res = await write(setup.app, setup.admin.cookie, [
		'post',
		`${API_PATHS.projects}/${setup.id}/archive`,
	]).send({});

	expect(res.status).toBe(204);
}

/**
 * @param setup - The app.
 * @param body - The request body.
 * @param as - Who sends it.
 * @param taskId - The task.
 * @returns The answer to a new comment.
 */
// oxlint-disable-next-line max-params -- what, who and where; the last two are optional
async function post(
	setup: Setup,
	body: object,
	as: SignedIn = setup.management,
	taskId: string = setup.task,
): Promise<request.Response> {
	return write(setup.app, as.cookie, ['post', `${API_PATHS.tasks}/${taskId}/comments`]).send(body);
}

/**
 * @param setup - The app.
 * @param text - What it says.
 * @param as - Who writes.
 * @param taskId - The task.
 * @returns The new comment's id.
 */
// oxlint-disable-next-line max-params -- what, who and where; the last two are optional
async function add(
	setup: Setup,
	text: string,
	as: SignedIn = setup.management,
	taskId: string = setup.task,
): Promise<string> {
	const res = await post(setup, { body: richText(text) }, as, taskId);

	expect(res.status).toBe(201);

	return createdResponseSchema.parse(res.body).id;
}

/**
 * @param setup - The app.
 * @param commentId - A comment.
 * @param as - Who changes it.
 * @param body - The request body.
 * @returns The answer.
 */
// oxlint-disable-next-line max-params -- which, who and what; the body is optional
async function edit(
	setup: Setup,
	commentId: string,
	as: SignedIn,
	body: object = OTHER_BODY,
): Promise<request.Response> {
	return write(setup.app, as.cookie, ['patch', `${API_PATHS.comments}/${commentId}`]).send(body);
}

/**
 * @param setup - The app.
 * @param commentId - A comment.
 * @param as - Who deletes it.
 * @returns The answer.
 */
async function remove(setup: Setup, commentId: string, as: SignedIn): Promise<request.Response> {
	return write(setup.app, as.cookie, ['delete', `${API_PATHS.comments}/${commentId}`]);
}

/**
 * @param setup - The app.
 * @param taskId - A task.
 * @returns It as the admin sees it.
 */
async function detail(setup: Setup, taskId: string = setup.task): Promise<TaskDetail> {
	const res = await get(setup, `${API_PATHS.tasks}/${taskId}`, setup.admin);

	expect(res.status).toBe(200);

	return taskDetailSchema.parse(res.body);
}

/**
 * @param setup - The app.
 * @returns How many comments are stored.
 */
async function stored(setup: Setup): Promise<number> {
	const rows = await setup.app.get<Db>(DB).select().from(taskComments);
	return rows.length;
}

/**
 * @param setup - The app.
 * @param commentId - A comment.
 * @returns The three writes of comments, with their bodies.
 */
function writes(setup: Setup, commentId: string): readonly (readonly [Route, object])[] {
	const body = { body: richText('Nein') };
	return [
		[['post', `${API_PATHS.tasks}/${setup.task}/comments`], body],
		[['patch', `${API_PATHS.comments}/${commentId}`], body],
		[['delete', `${API_PATHS.comments}/${commentId}`], {}],
	];
}

describe('comments', () => {
	afterEach(async () => {
		await Promise.all(apps.splice(0).map(async (app) => app.close()));
	});

	it('refuses every write without a session and from a foreign origin', async () => {
		const setup = await start();
		const id = await add(setup, 'Hallo');

		for (const [[method, path], body] of writes(setup, id)) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const anonymous = await writeRequest(setup.app, method, path).send(body);
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const foreign = await write(setup.app, setup.management.cookie, [method, path])
				.set('Origin', EVIL_ORIGIN)
				.send(body);

			expect(answerOf(anonymous)).toStrictEqual(UNAUTHENTICATED);
			expect(answerOf(foreign)).toStrictEqual(FORBIDDEN);
		}

		await expect(detail(setup)).resolves.toMatchObject({
			comments: [{ body: richText('Hallo'), editedAt: null }],
		});
	});

	it('takes a comment from the level comment on', async () => {
		const setup = await start();
		const body = { body: richText('Hallo') };

		expect(answerOf(await post(setup, body, setup.staff))).toStrictEqual(NOT_FOUND);

		await setException(setup, 'read');

		expect(answerOf(await post(setup, body, setup.staff))).toStrictEqual(FORBIDDEN);

		await setException(setup, 'comment');
		await add(setup, 'Hallo', setup.staff);

		await expect(stored(setup)).resolves.toBe(1);
	});

	it('refuses a blank text, an image, a javascript link and other bodies', async () => {
		const setup = await start();
		const id = await add(setup, 'Hallo');
		// Put together, so that no code here holds a script address.
		const link = { attrs: { href: ['javascript', 'alert(1)'].join(':') }, type: 'link' };
		const bodies = [
			{},
			{ body: null },
			{ body: 'Hallo' },
			{ body: { content: [], type: 'doc' } },
			{ body: richText('   ') },
			{ body: { content: [{ type: 'image' }], type: 'doc' } },
			{
				body: {
					content: [{ content: [{ marks: [link], text: 'x', type: 'text' }], type: 'paragraph' }],
					type: 'doc',
				},
			},
			{ body: richText('x'.repeat(10_001)) },
			{ body: richText('Hallo'), extra: true },
		];

		for (const body of bodies) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			expect(answerOf(await post(setup, body))).toStrictEqual(INVALID);
			// oxlint-disable-next-line no-await-in-loop -- one after another
			expect(answerOf(await edit(setup, id, setup.management, body))).toStrictEqual(INVALID);
		}

		await expect(detail(setup)).resolves.toMatchObject({
			comments: [{ body: richText('Hallo'), editedAt: null }],
		});
	});

	it('refuses every write in an archived project, which stays readable', async () => {
		const setup = await start();
		const id = await add(setup, 'Hallo');
		await archive(setup);

		for (const [route, body] of writes(setup, id)) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await write(setup.app, setup.management.cookie, route).send(body);

			expect(answerOf(res)).toStrictEqual(ARCHIVED);
		}

		await expect(detail(setup)).resolves.toMatchObject({
			comments: [{ body: richText('Hallo') }],
		});
	});

	it('lists comments oldest first with their author and marks an edited one', async () => {
		const setup = await start();
		const first = await add(setup, 'Erstens');
		const second = await add(setup, 'Zweitens', setup.board);

		const before = await detail(setup);

		expect(before.comments).toStrictEqual([
			{
				author: { active: true, id: setup.management.id, name: 'Hanna Verwaltung' },
				body: richText('Erstens'),
				createdAt: before.comments[0].createdAt,
				editedAt: null,
				id: first,
			},
			{
				author: { active: true, id: setup.board.id, name: 'Erika Beispiel' },
				body: richText('Zweitens'),
				createdAt: before.comments[1].createdAt,
				editedAt: null,
				id: second,
			},
		]);
		await expect(edit(setup, first, setup.management)).resolves.toMatchObject({ status: 204 });

		const after = await detail(setup);

		expect(after.comments[0].editedAt).not.toBeNull();
		expect(after.comments).toStrictEqual([
			{ ...before.comments[0], body: richText('Anders'), editedAt: after.comments[0].editedAt },
			before.comments[1],
		]);
	});

	it('lets only the author edit, and also manage delete', async () => {
		const setup = await start();
		const id = await add(setup, 'Hallo');

		expect(answerOf(await edit(setup, id, setup.board))).toStrictEqual(FORBIDDEN);
		expect(answerOf(await edit(setup, id, setup.admin))).toStrictEqual(FORBIDDEN);
		expect(answerOf(await remove(setup, id, setup.board))).toStrictEqual(FORBIDDEN);
		await expect(remove(setup, id, setup.admin)).resolves.toMatchObject({ status: 204 });
		await expect(stored(setup)).resolves.toBe(0);
	});

	it('lets the author delete their own with the level comment, but not with read', async () => {
		const setup = await start();
		await setException(setup, 'comment');
		const id = await add(setup, 'Hallo', setup.staff);
		await setException(setup, 'read');

		expect(answerOf(await edit(setup, id, setup.staff))).toStrictEqual(FORBIDDEN);
		expect(answerOf(await remove(setup, id, setup.staff))).toStrictEqual(FORBIDDEN);

		await setException(setup, 'comment');

		await expect(remove(setup, id, setup.staff)).resolves.toMatchObject({ status: 204 });
	});

	it('answers 404 for unknown ids', async () => {
		const setup = await start();
		const unknown = randomUUID();

		const missing = await post(setup, { body: richText('x') }, setup.management, unknown);

		expect(answerOf(missing)).toStrictEqual(NOT_FOUND);
		expect(answerOf(await edit(setup, unknown, setup.management))).toStrictEqual(NOT_FOUND);
		expect(answerOf(await remove(setup, unknown, setup.admin))).toStrictEqual(NOT_FOUND);
	});

	it('answers 404 without access, and refuses an id that is none', async () => {
		const setup = await start();
		const id = await add(setup, 'Hallo');

		expect(answerOf(await edit(setup, id, setup.staff))).toStrictEqual(NOT_FOUND);
		expect(answerOf(await remove(setup, id, setup.staff))).toStrictEqual(NOT_FOUND);
		expect(answerOf(await edit(setup, 'x', setup.management))).toStrictEqual(INVALID);
	});

	it('records a deletion with actor and author, and no text anywhere in the history', async () => {
		const setup = await start();
		const id = await add(setup, 'Vertraulicher Satz');
		await edit(setup, id, setup.management, { body: richText('Vertraulicher Nachsatz') });
		await remove(setup, id, setup.admin);

		const { history } = await detail(setup);

		expect(history.map((event) => event.kind)).toStrictEqual(['created', 'commentDeleted']);
		expect(history[1]).toMatchObject({
			actor: { id: setup.admin.id, name: 'Max Muster' },
			author: { id: setup.management.id, name: 'Hanna Verwaltung' },
		});

		const events = await setup.app
			.get<Db>(DB)
			.select({ data: taskEvents.data, kind: taskEvents.kind })
			.from(taskEvents)
			.orderBy(asc(taskEvents.id));

		expect(events).toStrictEqual([
			{ data: {}, kind: 'created' },
			{ data: { author: setup.management.id }, kind: 'commentDeleted' },
		]);
	});

	it('records that the author deleted their own comment', async () => {
		const setup = await start();
		const id = await add(setup, 'Hallo');

		await expect(remove(setup, id, setup.management)).resolves.toMatchObject({ status: 204 });

		const { history } = await detail(setup);

		expect(history.at(-1)).toMatchObject({
			actor: { id: setup.management.id },
			author: { id: setup.management.id },
			kind: 'commentDeleted',
		});
	});

	it('does not mark a comment as edited when its text stays the same', async () => {
		const setup = await start();
		const id = await add(setup, 'Hallo');

		const res = await edit(setup, id, setup.management, { body: richText('Hallo') });

		expect(res.status).toBe(204);
		await expect(detail(setup)).resolves.toMatchObject({
			comments: [{ body: richText('Hallo'), editedAt: null }],
		});
	});

	it('counts the comments in the project, the task and my tasks', async () => {
		const setup = await start();
		const other = await addTask(setup, 'Fenster');
		const child = await write(setup.app, setup.management.cookie, [
			'post',
			`${API_PATHS.projects}/${setup.id}/tasks`,
		]).send({ name: 'Laub', parentId: setup.task });
		const childId = createdResponseSchema.parse(child.body).id;
		await add(setup, 'Eins');
		await add(setup, 'Zwei', setup.board);
		await add(setup, 'Drei', setup.board, childId);
		await write(setup.app, setup.management.cookie, [
			'patch',
			`${API_PATHS.tasks}/${setup.task}`,
		]).send({ responsible: [{ kind: 'role', role: 'property_management' }] });

		const project = await get(setup, `${API_PATHS.projects}/${setup.id}`, setup.admin);
		const mine = await get(setup, API_PATHS.myTasks, setup.management);

		expect(projectDetailSchema.parse(project.body).tasks).toMatchObject([
			{ commentCount: 2, id: setup.task },
			{ commentCount: 0, id: other },
		]);
		await expect(detail(setup)).resolves.toMatchObject({
			children: [{ commentCount: 1, id: childId }],
			commentCount: 2,
		});
		expect(myTasksResponseSchema.parse(mine.body).tasks).toMatchObject([
			{ commentCount: 2, id: setup.task },
		]);
	});

	it('deletes the comments with their task and copies none with a duplicate', async () => {
		const setup = await start();
		await add(setup, 'Hallo');

		const copy = await write(setup.app, setup.management.cookie, [
			'post',
			`${API_PATHS.tasks}/${setup.task}/duplicate`,
		]).send({ sectionId: setup.section });
		const copyId = createdResponseSchema.parse(copy.body).id;

		await expect(detail(setup, copyId)).resolves.toMatchObject({ commentCount: 0, comments: [] });
		await expect(stored(setup)).resolves.toBe(1);
		await expect(
			write(setup.app, setup.board.cookie, ['delete', `${API_PATHS.tasks}/${setup.task}`]),
		).resolves.toMatchObject({ status: 204 });
		await expect(stored(setup)).resolves.toBe(0);
	});

	it('keeps the comment of an anonymized person without their name', async () => {
		const setup = await start();
		await add(setup, 'Hallo', setup.board);
		const users = createUsersRepository(setup.app.get<Db>(DB));
		await users.setDeactivated(setup.board.id, new Date());
		await users.anonymize(setup.board.id, new Date());

		const { comments } = await detail(setup);

		expect(comments).toMatchObject([{ author: { id: setup.board.id, name: null } }]);
	});
});
