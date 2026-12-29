import { randomUUID } from 'node:crypto';

import {
	API_PATHS,
	type AccessLevel,
	DEFAULT_PROJECT_LEVELS,
	type Locale,
	type ProjectSummary,
	ROLES,
	projectDetailSchema,
	projectHistoryResponseSchema,
	projectListResponseSchema,
	projectPeopleResponseSchema,
	rightsResponseSchema,
} from '@wegweiser/shared';
import { asc, eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import {
	auditEntries,
	projectPersonLevels,
	projects,
	sections,
	taskEvents,
	tasks,
	users,
} from '#/db/schema';
import { asOwner } from '#test/db-roles';
import { captureLogs } from '#test/logs';
import { createProject } from '#test/projects';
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

const PROJECTS = API_PATHS.projects;
const EVIL_ORIGIN = 'https://evil.example';

const UNAUTHENTICATED = { body: { error: 'unauthenticated' }, status: 401 };
const FORBIDDEN = { body: { error: 'forbidden' }, status: 403 };
const NOT_FOUND = { body: { error: 'not_found' }, status: 404 };
const ARCHIVED = { body: { error: 'project_archived' }, status: 409 };
const INVALID = { body: { error: 'invalid_request' }, status: 400 };

/** The levels of `DEFAULT_PROJECT_LEVELS` that grant access. */
const COPIED_LEVELS = Object.fromEntries(
	ROLES.flatMap((role) => {
		const level = DEFAULT_PROJECT_LEVELS[role];
		return level === null ? [] : [[role, level]];
	}),
);

/** The role levels of a new project as `PUT rights` takes them. */
const DEFAULT_ROLES = {
	admin: 'manage',
	board: 'delete',
	property_management: 'write',
} as const;

interface Setup {
	readonly app: TestApp;
	readonly admin: SignedIn;
	readonly board: SignedIn;
	readonly management: SignedIn;
	readonly staff: SignedIn;
	/** A new project by the admin. */
	readonly id: string;
}

/**
 * @param app - The app under test.
 * @param cookie - The session.
 * @param path - What follows `/api/projects`.
 * @returns The answer.
 */
async function get(app: TestApp, cookie: string, path = ''): Promise<request.Response> {
	return request(app.getHttpServer()).get(`${PROJECTS}${path}`).set('Cookie', cookie);
}

/**
 * @param app - The app under test.
 * @param cookie - The session.
 * @returns The projects the person sees.
 */
async function listOf(app: TestApp, cookie: string): Promise<ProjectSummary[]> {
	const res = await get(app, cookie);

	expect(res.status).toBe(200);

	return projectListResponseSchema.parse(res.body).projects;
}

/**
 * @param setup - The app.
 * @param rights - The new rights.
 * @param rights.roles - The level per role.
 * @param rights.people - The exceptions.
 * @returns The answer to the admin's `PUT rights`.
 */
async function setRights(
	setup: Setup,
	rights: {
		readonly roles?: Readonly<Record<string, AccessLevel | null>>;
		readonly people?: readonly { readonly id: string; readonly level: AccessLevel }[];
	},
): Promise<request.Response> {
	const { people = [], roles = DEFAULT_ROLES } = rights;
	return write(setup.app, setup.admin.cookie, ['put', `${PROJECTS}/${setup.id}/rights`]).send({
		people,
		roles,
	});
}

/**
 * @param app - The app under test.
 * @returns The history, oldest first.
 */
async function history(app: TestApp): Promise<(typeof auditEntries.$inferSelect)[]> {
	return app.get<Db>(DB).select().from(auditEntries).orderBy(asc(auditEntries.id));
}

/**
 * @param path - The path of a project.
 * @returns Every write route of a project, with a valid body.
 */
function writeRoutes(path: string): { body: object; route: Route }[] {
	return [
		{ body: { name: 'Neuer Name' }, route: ['patch', path] },
		{ body: { people: [], roles: {} }, route: ['put', `${path}/rights`] },
		{ body: {}, route: ['post', `${path}/archive`] },
		{ body: {}, route: ['post', `${path}/restore`] },
	];
}

describe('the projects api', () => {
	let app: TestApp | undefined;

	async function start(locale: Locale = 'de'): Promise<Setup> {
		app = await createTestApp();
		const admin = await signedIn(app);
		await app.get<Db>(DB).update(users).set({ locale }).where(eq(users.id, admin.id));
		const board = await signedIn(app, { name: 'Erika Beispiel', roles: ['board'] });
		const management = await signedIn(app, {
			name: 'Hans Verwalter',
			roles: ['property_management'],
		});
		const staff = await signedIn(app, { name: 'Paula Probe', roles: ['house_staff'] });
		const id = await createProject(app, admin.cookie, 'Dachsanierung');
		return { admin, app, board, id, management, staff };
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('lists a new project with each person’s level, and nothing for house staff', async () => {
		const setup = await start();
		const summary = { archived: false, id: setup.id, name: 'Dachsanierung', openTasks: 0 };

		await expect(listOf(setup.app, setup.board.cookie)).resolves.toStrictEqual([
			{ ...summary, level: 'delete' },
		]);
		await expect(listOf(setup.app, setup.management.cookie)).resolves.toStrictEqual([
			{ ...summary, level: 'write' },
		]);
		await expect(listOf(setup.app, setup.admin.cookie)).resolves.toStrictEqual([
			{ ...summary, level: 'manage' },
		]);
		await expect(listOf(setup.app, setup.staff.cookie)).resolves.toStrictEqual([]);
		expect(answerOf(await get(setup.app, setup.staff.cookie, `/${setup.id}`))).toStrictEqual(
			NOT_FOUND,
		);
	});

	it('copies the default levels and records the creation', async () => {
		const setup = await start();
		const res = await get(setup.app, setup.admin.cookie, `/${setup.id}/rights`);

		expect(rightsResponseSchema.parse(res.body)).toStrictEqual({
			people: [],
			roles: COPIED_LEVELS,
		});
		await expect(history(setup.app)).resolves.toMatchObject([
			{
				action: 'project.created',
				actorId: setup.admin.id,
				data: {},
				projectId: setup.id,
				subjectId: setup.id,
				subjectType: 'project',
			},
		]);
	});

	it.each([
		['de', ['Zu erledigen', 'In Arbeit', 'Erledigt']],
		['en', ['To do', 'In progress', 'Done']],
	] as const)('starts a project with three sections in %s', async (locale, names) => {
		const setup = await start(locale);
		const res = await get(setup.app, setup.board.cookie, `/${setup.id}`);
		const detail = projectDetailSchema.parse(res.body);

		expect(detail).toMatchObject({
			archived: false,
			id: setup.id,
			level: 'delete',
			name: 'Dachsanierung',
			tasks: [],
		});
		expect(
			detail.sections.map((section: Readonly<{ name: string }>) => section.name),
		).toStrictEqual(names);

		const rows = await setup.app.get<Db>(DB).select().from(sections).orderBy(sections.position);

		expect(rows.map((row) => row.position)).toStrictEqual([0, 1, 2]);
	});

	it('counts open tasks and sub-tasks', async () => {
		const setup = await start();
		const db = setup.app.get<Db>(DB);
		const [section] = await db.select().from(sections).limit(1);
		const base = { createdBy: setup.admin.id, position: 0, projectId: setup.id };
		const [parent] = await db
			.insert(tasks)
			.values({ ...base, name: 'Angebote einholen', sectionId: section.id })
			.returning();
		await db.insert(tasks).values([
			{ ...base, name: 'Dachdecker fragen', parentId: parent.id },
			{ ...base, completedAt: new Date(), name: 'Liste lesen', sectionId: section.id },
		]);

		await expect(listOf(setup.app, setup.board.cookie)).resolves.toMatchObject([{ openTasks: 2 }]);
	});

	it('lets a person exception raise the level and never lower it', async () => {
		const setup = await start();

		const res = await setRights(setup, {
			people: [
				{ id: setup.staff.id, level: 'write' },
				{ id: setup.board.id.toUpperCase(), level: 'read' },
			],
		});

		expect(res.status).toBe(204);
		await expect(listOf(setup.app, setup.staff.cookie)).resolves.toMatchObject([
			{ level: 'write' },
		]);
		await expect(listOf(setup.app, setup.board.cookie)).resolves.toMatchObject([
			{ level: 'delete' },
		]);

		const read = await get(setup.app, setup.admin.cookie, `/${setup.id}/rights`);
		const rights = rightsResponseSchema.parse(read.body);

		expect(rights.people).toStrictEqual([
			{ level: 'read', person: { active: true, id: setup.board.id, name: 'Erika Beispiel' } },
			{ level: 'write', person: { active: true, id: setup.staff.id, name: 'Paula Probe' } },
		]);
	});

	it('records a change of rights with people only as ids', async () => {
		const setup = await start();
		await setRights(setup, { people: [{ id: setup.staff.id, level: 'read' }] });

		const [, entry] = await history(setup.app);

		expect(entry).toMatchObject({
			action: 'project.rights_changed',
			actorId: setup.admin.id,
			projectId: setup.id,
			subjectType: 'project',
		});
		expect(entry.data).toStrictEqual({
			after: { people: [{ id: setup.staff.id, level: 'read' }], roles: DEFAULT_ROLES },
			before: { people: [], roles: DEFAULT_ROLES },
		});
	});

	it('leaves no entry when nothing changes', async () => {
		const setup = await start();
		await setRights(setup, {});
		await write(setup.app, setup.admin.cookie, ['patch', `${PROJECTS}/${setup.id}`]).send({
			name: 'Dachsanierung',
		});
		await write(setup.app, setup.admin.cookie, ['post', `${PROJECTS}/${setup.id}/restore`]);

		await expect(history(setup.app)).resolves.toHaveLength(1);
	});

	it('takes a role left out or null as no access, but always keeps admin at manage', async () => {
		const setup = await start();

		const changed = await setRights(setup, { roles: { property_management: null } });

		expect(changed.status).toBe(204);
		await expect(listOf(setup.app, setup.board.cookie)).resolves.toStrictEqual([]);
		await expect(listOf(setup.app, setup.management.cookie)).resolves.toStrictEqual([]);
		await expect(listOf(setup.app, setup.admin.cookie)).resolves.toMatchObject([
			{ level: 'manage' },
		]);

		const res = await get(setup.app, setup.admin.cookie, `/${setup.id}/rights`);

		expect(rightsResponseSchema.parse(res.body).roles).toStrictEqual({ admin: 'manage' });
	});

	it('refuses to lower the admin level', async () => {
		const setup = await start();

		for (const admin of ['delete', null] as const) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await setRights(setup, { roles: { ...DEFAULT_ROLES, admin } });

			expect(answerOf(res)).toStrictEqual(INVALID);
		}

		await expect(history(setup.app)).resolves.toHaveLength(1);
	});

	it('takes as a new exception only a person who can be chosen, and keeps the others', async () => {
		const setup = await start();
		const db = setup.app.get<Db>(DB);
		const gone = await createUser(setup.app, { deactivated: true });

		for (const id of [gone.id, randomUUID()]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await setRights(setup, { people: [{ id, level: 'read' }] });

			expect(answerOf(res)).toStrictEqual(INVALID);
		}
		await db
			.insert(projectPersonLevels)
			.values({ level: 'read', projectId: setup.id, userId: gone.id });

		const res = await setRights(setup, { people: [{ id: gone.id, level: 'write' }] });

		expect(res.status).toBe(204);

		const rights = await get(setup.app, setup.admin.cookie, `/${setup.id}/rights`);

		expect(rightsResponseSchema.parse(rights.body).people).toMatchObject([
			{ level: 'write', person: { active: false, id: gone.id } },
		]);
	});

	it('makes a person’s next request answer 404 once their level is gone', async () => {
		const setup = await start();

		const before = await get(setup.app, setup.board.cookie, `/${setup.id}`);

		expect(before.status).toBe(200);

		await setRights(setup, { roles: { property_management: 'write' } });

		expect(answerOf(await get(setup.app, setup.board.cookie, `/${setup.id}`))).toStrictEqual(
			NOT_FOUND,
		);
	});

	it('renames a project and records it', async () => {
		const setup = await start();
		const res = await write(setup.app, setup.admin.cookie, [
			'patch',
			`${PROJECTS}/${setup.id}`,
		]).send({ name: '  Dach und Fassade ' });

		expect(res.status).toBe(204);
		await expect(listOf(setup.app, setup.admin.cookie)).resolves.toMatchObject([
			{ name: 'Dach und Fassade' },
		]);
		await expect(history(setup.app)).resolves.toMatchObject([
			{},
			{ action: 'project.renamed', data: {}, projectId: setup.id },
		]);
	});

	it('records the id of the project in lowercase, whatever case the path has', async () => {
		const setup = await start();
		const res = await write(setup.app, setup.admin.cookie, [
			'patch',
			`${PROJECTS}/${setup.id.toUpperCase()}`,
		]).send({ name: 'Fassade' });

		expect(res.status).toBe(204);
		await expect(history(setup.app)).resolves.toMatchObject([
			{},
			{ action: 'project.renamed', projectId: setup.id, subjectId: setup.id },
		]);
	});

	it('lets a person with manage by exception see, restore and rename an archived project', async () => {
		const setup = await start();
		const path = `${PROJECTS}/${setup.id}`;
		await setRights(setup, { people: [{ id: setup.staff.id, level: 'manage' }] });
		await write(setup.app, setup.admin.cookie, ['post', `${path}/archive`]);

		await expect(listOf(setup.app, setup.staff.cookie)).resolves.toMatchObject([
			{ archived: true, level: 'manage' },
		]);

		const restored = await write(setup.app, setup.staff.cookie, ['post', `${path}/restore`]);
		const renamed = await write(setup.app, setup.staff.cookie, ['patch', path]).send({
			name: 'Fassade',
		});

		expect([restored.status, renamed.status]).toStrictEqual([204, 204]);
	});

	it('archives: read-only and listed only for manage, until restored', async () => {
		const setup = await start();
		const path = `${PROJECTS}/${setup.id}`;
		const archived = await write(setup.app, setup.admin.cookie, ['post', `${path}/archive`]);

		expect(archived.status).toBe(204);
		await expect(listOf(setup.app, setup.board.cookie)).resolves.toStrictEqual([]);
		await expect(listOf(setup.app, setup.admin.cookie)).resolves.toMatchObject([
			{ archived: true },
		]);

		const detail = await get(setup.app, setup.board.cookie, `/${setup.id}`);

		expect(detail.body).toMatchObject({ archived: true });

		const writes: readonly [Route, object][] = [
			[['patch', path], { name: 'Neuer Name' }],
			[['put', `${path}/rights`], { people: [], roles: {} }],
			[['post', `${path}/archive`], {}],
		];
		for (const [route, body] of writes) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await write(setup.app, setup.admin.cookie, route).send(body);

			expect(answerOf(res)).toStrictEqual(ARCHIVED);
		}
	});

	it('brings an archived project back with restore, and records both', async () => {
		const setup = await start();
		const path = `${PROJECTS}/${setup.id}`;
		await write(setup.app, setup.admin.cookie, ['post', `${path}/archive`]);

		const restored = await write(setup.app, setup.admin.cookie, ['post', `${path}/restore`]);

		expect(restored.status).toBe(204);
		await expect(listOf(setup.app, setup.board.cookie)).resolves.toMatchObject([
			{ archived: false, name: 'Dachsanierung' },
		]);
		await expect(history(setup.app)).resolves.toMatchObject([
			{ action: 'project.created' },
			{ action: 'project.archived', projectId: setup.id },
			{ action: 'project.restored', projectId: setup.id },
		]);
	});

	it('changes nothing when the history cannot be written', async () => {
		const setup = await start();
		const db = setup.app.get<Db>(DB);
		const path = `${PROJECTS}/${setup.id}`;
		await asOwner(db, async () =>
			db.execute(sql`revoke insert on audit_entries from wegweiser_app`),
		);
		captureLogs();
		const statuses = [
			await write(setup.app, setup.admin.cookie, ['patch', path]).send({ name: 'Neuer Name' }),
			await write(setup.app, setup.admin.cookie, ['post', `${path}/archive`]),
			await setRights(setup, { roles: {} }),
			await write(setup.app, setup.admin.cookie, ['post', PROJECTS]).send({ name: 'Garten' }),
		].map((res: Readonly<{ status: number }>) => res.status);

		expect(statuses).toStrictEqual([500, 500, 500, 500]);
		await expect(db.select().from(projects)).resolves.toMatchObject([
			{ archivedAt: null, name: 'Dachsanierung' },
		]);
		await expect(listOf(setup.app, setup.board.cookie)).resolves.toHaveLength(1);
	});

	it('lists as people those who are active and may read', async () => {
		const setup = await start();
		await createUser(setup.app, { deactivated: true, name: 'Alt Beispiel' });
		await createUser(setup.app, { name: 'Otto Eigentum', roles: ['owner'] });
		const extra = await createUser(setup.app, { name: 'Ärmel Probe', roles: ['resident'] });
		await setRights(setup, { people: [{ id: extra.id, level: 'read' }] });

		const res = await get(setup.app, setup.management.cookie, `/${setup.id}/people`);

		expect(
			projectPeopleResponseSchema
				.parse(res.body)
				.people.map((person: Readonly<{ name: string | null }>) => person.name),
		).toStrictEqual(['Ärmel Probe', 'Erika Beispiel', 'Hans Verwalter', 'Max Muster']);
	});

	it('offers manage everyone active for an exception, id and name only', async () => {
		const setup = await start();
		await createUser(setup.app, { deactivated: true, name: 'Alt Beispiel' });
		const gone = await createUser(setup.app, { name: 'Gerd Gelöscht', roles: ['owner'] });
		await setup.app
			.get<Db>(DB)
			.update(users)
			.set({ anonymizedAt: new Date('2027-01-01Z') })
			.where(eq(users.id, gone.id));
		await createUser(setup.app, { name: 'Ärmel Probe', roles: ['resident'] });

		const res = await get(setup.app, setup.admin.cookie, `/${setup.id}/rights/candidates`);

		expect(res.status).toBe(200);

		const { people } = projectPeopleResponseSchema.parse(res.body);

		expect(people.map((person: Readonly<{ name: string | null }>) => person.name)).toStrictEqual([
			'Ärmel Probe',
			'Erika Beispiel',
			'Hans Verwalter',
			'Max Muster',
			'Paula Probe',
		]);

		// Id, name and whether they may be chosen: no address and no roles.
		const raw: unknown = res.body;

		expect(raw).toStrictEqual({
			people: people.map(({ id, name }: Readonly<{ id: string; name: string | null }>) => ({
				active: true,
				id,
				name,
			})),
		});
	});

	it('refuses the candidates below manage', async () => {
		const setup = await start();
		for (const { cookie } of [setup.board, setup.management]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await get(setup.app, cookie, `/${setup.id}/rights/candidates`);

			expect(answerOf(res)).toStrictEqual(FORBIDDEN);
		}
	});

	it('lists the deleted tasks, newest first', async () => {
		const setup = await start();
		const db = setup.app.get<Db>(DB);
		const event = { actorId: setup.board.id, projectId: setup.id, taskId: randomUUID() };
		await db.insert(taskEvents).values([
			{ ...event, kind: 'created' },
			{ ...event, data: { name: 'Erste' }, kind: 'deleted', occurredAt: new Date('2027-01-01Z') },
			{ ...event, data: { name: 'Zweite' }, kind: 'deleted', occurredAt: new Date('2027-01-02Z') },
		]);

		const res = await get(setup.app, setup.management.cookie, `/${setup.id}/history`);
		const actor = { active: true, id: setup.board.id, name: 'Erika Beispiel' };

		expect(projectHistoryResponseSchema.parse(res.body).entries).toMatchObject([
			{ actor, at: '2027-01-02T00:00:00.000Z', taskName: 'Zweite' },
			{ actor, at: '2027-01-01T00:00:00.000Z', taskName: 'Erste' },
		]);
	});

	it('lets only an admin create a project', async () => {
		const setup = await start();
		const res = await write(setup.app, setup.board.cookie, ['post', PROJECTS]).send({
			name: 'Garten',
		});

		expect(answerOf(res)).toStrictEqual(FORBIDDEN);
		await expect(setup.app.get<Db>(DB).select().from(projects)).resolves.toHaveLength(1);
	});

	it('refuses a blank and a too long name', async () => {
		const setup = await start();
		for (const name of ['  ', 'x'.repeat(101)]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await write(setup.app, setup.admin.cookie, ['post', PROJECTS]).send({ name });

			expect(answerOf(res)).toStrictEqual(INVALID);
		}
	});

	it('refuses a name with a null character, new or changed', async () => {
		const setup = await start();
		const id = await createProject(setup.app, setup.admin.cookie, 'Dachsanierung');

		for (const route of [
			['post', PROJECTS],
			['patch', `${PROJECTS}/${id}`],
		] as const) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await write(setup.app, setup.admin.cookie, [...route]).send({ name: 'a\u0000b' });

			expect(answerOf(res)).toStrictEqual(INVALID);
		}
	});

	it('hides every route from a person without access', async () => {
		const setup = await start();
		const path = `${PROJECTS}/${setup.id}`;
		for (const tail of ['', '/rights', '/rights/candidates', '/people', '/history']) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await get(setup.app, setup.staff.cookie, `/${setup.id}${tail}`);

			expect(answerOf(res)).toStrictEqual(NOT_FOUND);
		}
		for (const route of writeRoutes(path)) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await write(setup.app, setup.staff.cookie, route.route).send(route.body);

			expect(answerOf(res)).toStrictEqual(NOT_FOUND);
		}
	});

	it('needs manage for the rights and for every change of the project', async () => {
		const setup = await start();
		const path = `${PROJECTS}/${setup.id}`;

		expect(answerOf(await get(setup.app, setup.board.cookie, `/${setup.id}/rights`))).toStrictEqual(
			FORBIDDEN,
		);

		for (const route of writeRoutes(path)) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await write(setup.app, setup.board.cookie, route.route).send(route.body);

			expect(answerOf(res)).toStrictEqual(FORBIDDEN);
		}

		await expect(history(setup.app)).resolves.toHaveLength(1);
	});

	it('refuses a request without a session and a write from another origin', async () => {
		const setup = await start();
		const path = `${PROJECTS}/${setup.id}`;
		const own = `/${setup.id}`;
		const tails = ['', own, `${own}/rights`, `${own}/rights/candidates`, `${own}/people`];
		for (const tail of [...tails, `${own}/history`]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await request(setup.app.getHttpServer()).get(`${PROJECTS}${tail}`);

			expect(answerOf(res)).toStrictEqual(UNAUTHENTICATED);
		}
		const create = { body: { name: 'Garten' }, route: ['post', PROJECTS] as Route };
		for (const { body, route } of [create, ...writeRoutes(path)]) {
			const [method, url] = route;
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const anonymous = await writeRequest(setup.app, method, url).send(body);
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const foreign = await write(setup.app, setup.admin.cookie, route)
				.set('Origin', EVIL_ORIGIN)
				.send(body);

			expect(answerOf(anonymous)).toStrictEqual(UNAUTHENTICATED);
			expect(answerOf(foreign)).toStrictEqual(FORBIDDEN);
		}

		await expect(history(setup.app)).resolves.toHaveLength(1);
	});

	it('answers a client error for a malformed or unknown id', async () => {
		const setup = await start();

		expect(answerOf(await get(setup.app, setup.admin.cookie, '/abc'))).toStrictEqual(INVALID);
		expect(answerOf(await get(setup.app, setup.admin.cookie, '/abc/rights'))).toStrictEqual(
			INVALID,
		);

		for (const route of writeRoutes(`${PROJECTS}/abc`)) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await write(setup.app, setup.admin.cookie, route.route).send(route.body);

			expect(answerOf(res)).toStrictEqual(INVALID);
		}

		const unknown = `/${randomUUID()}`;

		expect(answerOf(await get(setup.app, setup.admin.cookie, unknown))).toStrictEqual(NOT_FOUND);
	});
});
