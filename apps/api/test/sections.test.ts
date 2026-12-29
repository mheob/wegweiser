import { randomUUID } from 'node:crypto';

import { API_PATHS, createdResponseSchema, projectDetailSchema } from '@wegweiser/shared';
import { asc, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import { sections, taskEvents, tasks } from '#/db/schema';
import { createProject } from '#test/projects';
import { createTestApp, type TestApp } from '#test/test-app';
import { type Route, type SignedIn, answerOf, signedIn, write, writeRequest } from '#test/users';

const EVIL_ORIGIN = 'https://evil.example';

const UNAUTHENTICATED = { body: { error: 'unauthenticated' }, status: 401 };
const FORBIDDEN = { body: { error: 'forbidden' }, status: 403 };
const NOT_FOUND = { body: { error: 'not_found' }, status: 404 };
const INVALID = { body: { error: 'invalid_request' }, status: 400 };
const ARCHIVED = { body: { error: 'project_archived' }, status: 409 };
const NOT_EMPTY = { body: { error: 'section_not_empty' }, status: 409 };
const LAST = { body: { error: 'last_section' }, status: 409 };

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
 * @param app - The app under test.
 * @param id - A project.
 * @returns Its sections as stored, in order.
 */
async function rows(app: TestApp, id: string): Promise<(typeof sections.$inferSelect)[]> {
	return app
		.get<Db>(DB)
		.select()
		.from(sections)
		.where(eq(sections.projectId, id))
		.orderBy(asc(sections.position));
}

/**
 * @param app - The app under test.
 * @returns Every task with its place, by name.
 */
async function places(
	app: TestApp,
): Promise<{ name: string; sectionId: string | null; position: number }[]> {
	return app
		.get<Db>(DB)
		.select({ name: tasks.name, position: tasks.position, sectionId: tasks.sectionId })
		.from(tasks)
		.orderBy(asc(tasks.name));
}

/**
 * @param setup - The app.
 * @param sectionId - Where the tasks go.
 * @param added - What to add.
 * @param added.names - Their names, in order.
 * @param added.projectId - Their project, as stored.
 */
async function addTasks(
	setup: Setup,
	sectionId: string,
	{
		names,
		projectId = setup.id,
	}: { readonly names: readonly string[]; readonly projectId?: string },
): Promise<void> {
	await setup.app
		.get<Db>(DB)
		.insert(tasks)
		.values(
			names.map((name, position) => ({
				createdBy: setup.admin.id,
				name,
				position,
				projectId,
				sectionId,
			})),
		);
}

/**
 * @param setup - The app.
 * @param sectionId - The section to delete.
 * @param moveTo - Where its tasks go.
 * @returns The answer to the board member.
 */
async function remove(
	setup: Setup,
	sectionId: string,
	moveTo: string | null,
): Promise<request.Response> {
	return write(setup.app, setup.board.cookie, [
		'post',
		`${API_PATHS.sections}/${sectionId}/delete`,
	]).send({ moveTo });
}

/**
 * @param setup - The app.
 * @param sectionId - A section.
 * @param body - The changes.
 * @returns The answer to the board member.
 */
async function update(setup: Setup, sectionId: string, body: object): Promise<request.Response> {
	return write(setup.app, setup.board.cookie, ['patch', `${API_PATHS.sections}/${sectionId}`]).send(
		body,
	);
}

/**
 * @param setup - The app.
 * @param projectId - A project.
 * @param sectionId - A section.
 * @returns Every route of sections, with a valid body.
 */
function routes(projectId: string, sectionId: string): { body: object; route: Route }[] {
	return [
		{ body: { name: 'Neu' }, route: ['post', `${API_PATHS.projects}/${projectId}/sections`] },
		{ body: { name: 'Anders' }, route: ['patch', `${API_PATHS.sections}/${sectionId}`] },
		{ body: { moveTo: null }, route: ['post', `${API_PATHS.sections}/${sectionId}/delete`] },
	];
}

describe('the sections api', () => {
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
		const stored = await rows(app, id);
		const [first, second, third] = stored.map((row) => row.id);
		return { admin, app, board, first, id, management, second, staff, third };
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('appends a new section', async () => {
		const setup = await start();

		const res = await write(setup.app, setup.board.cookie, [
			'post',
			`${API_PATHS.projects}/${setup.id.toUpperCase()}/sections`,
		]).send({ name: '  Angebote  ' });

		expect(res.status).toBe(201);

		const { id } = createdResponseSchema.parse(res.body);
		const stored = await rows(setup.app, setup.id);

		expect(stored.map((row) => row.position)).toStrictEqual([0, 1, 2, 3]);
		expect(stored[3]).toMatchObject({ id, name: 'Angebote' });
	});

	it('renames and reorders, keeping the positions without gaps', async () => {
		const setup = await start();
		const { first, second, third } = setup;
		const order = async (): Promise<[string, number][]> => {
			const stored = await rows(setup.app, setup.id);
			return stored.map((row) => [row.id, row.position]);
		};

		await expect(update(setup, third.toUpperCase(), { index: 0 })).resolves.toMatchObject({
			status: 204,
		});
		await expect(order()).resolves.toStrictEqual([
			[third, 0],
			[first, 1],
			[second, 2],
		]);

		// Past the end is the end.
		await expect(update(setup, third, { index: 99, name: 'Fertig' })).resolves.toMatchObject({
			status: 204,
		});
		await expect(order()).resolves.toStrictEqual([
			[first, 0],
			[second, 1],
			[third, 2],
		]);

		const res = await request(setup.app.getHttpServer())
			.get(`${API_PATHS.projects}/${setup.id}`)
			.set('Cookie', setup.board.cookie);

		expect(projectDetailSchema.parse(res.body).sections[2]).toStrictEqual({
			id: third,
			name: 'Fertig',
		});
	});

	it('refuses a change of nothing', async () => {
		const setup = await start();

		for (const body of [{}, { position: 1 }, { index: -1 }, { name: ' ' }]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			expect(answerOf(await update(setup, setup.first, body))).toStrictEqual(INVALID);
		}
	});

	it('refuses a name with a null character, new or changed', async () => {
		const setup = await start();
		const name = 'a\u0000b';
		const created = await write(setup.app, setup.board.cookie, [
			'post',
			`${API_PATHS.projects}/${setup.id}/sections`,
		]).send({ name });

		expect(answerOf(created)).toStrictEqual(INVALID);
		expect(answerOf(await update(setup, setup.first, { name }))).toStrictEqual(INVALID);
	});

	it('deletes an empty section and closes the gap', async () => {
		const setup = await start();

		await expect(remove(setup, setup.first, null)).resolves.toMatchObject({ status: 204 });

		const stored = await rows(setup.app, setup.id);

		expect(stored.map((row) => [row.id, row.position])).toStrictEqual([
			[setup.second, 0],
			[setup.third, 1],
		]);
	});

	it('never drops the tasks of a section without a target', async () => {
		const setup = await start();
		await addTasks(setup, setup.first, { names: ['A', 'B'] });
		const before = await places(setup.app);

		expect(answerOf(await remove(setup, setup.first, null))).toStrictEqual(NOT_EMPTY);
		await expect(places(setup.app)).resolves.toStrictEqual(before);
		await expect(rows(setup.app, setup.id)).resolves.toHaveLength(3);
	});

	it('appends the tasks to the target in their order and records each move', async () => {
		const setup = await start();
		const { first, second } = setup;
		await addTasks(setup, second, { names: ['C', 'D'] });
		await addTasks(setup, first, { names: ['A', 'B'] });
		const db = setup.app.get<Db>(DB);
		const [parent] = await db.select().from(tasks).where(eq(tasks.name, 'A'));
		await db.insert(tasks).values({
			createdBy: setup.admin.id,
			name: 'E',
			parentId: parent.id,
			position: 0,
			projectId: setup.id,
		});

		await expect(remove(setup, first, second.toUpperCase())).resolves.toMatchObject({
			status: 204,
		});

		await expect(places(setup.app)).resolves.toStrictEqual([
			{ name: 'A', position: 2, sectionId: second },
			{ name: 'B', position: 3, sectionId: second },
			{ name: 'C', position: 0, sectionId: second },
			{ name: 'D', position: 1, sectionId: second },
			{ name: 'E', position: 0, sectionId: null },
		]);

		const events = await db.select().from(taskEvents).orderBy(asc(taskEvents.id));
		const event = {
			actorId: setup.board.id,
			data: { section: 'In Arbeit' },
			kind: 'section',
			projectId: setup.id,
		};

		expect(events).toMatchObject([{ ...event, taskId: parent.id }, event]);
	});

	it('keeps the last section', async () => {
		const setup = await start();
		await remove(setup, setup.first, null);
		await remove(setup, setup.second, null);

		expect(answerOf(await remove(setup, setup.third, null))).toStrictEqual(LAST);
		await expect(rows(setup.app, setup.id)).resolves.toHaveLength(1);
	});

	it('takes only another section of the same project as the target', async () => {
		const setup = await start();
		const other = await createProject(setup.app, setup.admin.cookie, 'Garten');
		const [foreign] = await rows(setup.app, other);
		await addTasks(setup, setup.first, { names: ['A'] });
		await remove(setup, setup.third, null);
		const before = await places(setup.app);

		for (const moveTo of [foreign.id, setup.third, randomUUID()]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			expect(answerOf(await remove(setup, setup.first, moveTo))).toStrictEqual(NOT_FOUND);
		}

		// An empty section checks its target too.
		expect(answerOf(await remove(setup, setup.second, foreign.id))).toStrictEqual(NOT_FOUND);
		expect(answerOf(await remove(setup, setup.first, setup.first))).toStrictEqual(INVALID);

		await expect(places(setup.app)).resolves.toStrictEqual(before);
		await expect(rows(setup.app, setup.id)).resolves.toHaveLength(2);
	});

	it('does not move a task of another project that is stored in the section', async () => {
		const setup = await start();
		const other = await createProject(setup.app, setup.admin.cookie, 'Garten');
		await addTasks(setup, setup.first, { names: ['A'], projectId: other });
		const before = await places(setup.app);

		expect(answerOf(await remove(setup, setup.first, setup.second))).toStrictEqual(NOT_EMPTY);
		await expect(places(setup.app)).resolves.toStrictEqual(before);
		await expect(setup.app.get<Db>(DB).select().from(taskEvents)).resolves.toStrictEqual([]);
	});

	it('answers 404 alike for an unknown section and one of a hidden project', async () => {
		const setup = await start();

		for (const { body, route } of [
			...routes(setup.id, setup.first),
			...routes(randomUUID(), randomUUID()),
		]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await write(setup.app, setup.staff.cookie, route).send(body);

			expect(answerOf(res)).toStrictEqual(NOT_FOUND);
		}

		expect(answerOf(await update(setup, 'abc', { name: 'X' }))).toStrictEqual(INVALID);
	});

	it('needs delete', async () => {
		const setup = await start();

		for (const { body, route } of routes(setup.id, setup.first)) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await write(setup.app, setup.management.cookie, route).send(body);

			expect(answerOf(res)).toStrictEqual(FORBIDDEN);
		}

		await expect(rows(setup.app, setup.id)).resolves.toHaveLength(3);
	});

	it('refuses every change of an archived project', async () => {
		const setup = await start();
		await write(setup.app, setup.admin.cookie, [
			'post',
			`${API_PATHS.projects}/${setup.id}/archive`,
		]);

		for (const { body, route } of routes(setup.id, setup.first)) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await write(setup.app, setup.board.cookie, route).send(body);

			expect(answerOf(res)).toStrictEqual(ARCHIVED);
		}
	});

	it('refuses a request without a session and a write from another origin', async () => {
		const setup = await start();
		const before = await rows(setup.app, setup.id);

		for (const { body, route } of routes(setup.id, setup.first)) {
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

		await expect(rows(setup.app, setup.id)).resolves.toStrictEqual(before);
	});
});
