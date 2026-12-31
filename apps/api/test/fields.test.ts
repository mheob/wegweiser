import { randomUUID } from 'node:crypto';

import {
	API_PATHS,
	createdResponseSchema,
	FIELD_TYPES,
	type FieldType,
	MAX_FIELDS,
	MAX_OPTIONS,
	type ProjectField,
	projectFieldsResponseSchema,
	taskDetailSchema,
} from '@wegweiser/shared';
import { asc, eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import {
	auditEntries,
	customFieldOptions,
	customFields,
	customFieldValues,
	sections,
	serviceProviders,
	taskEvents,
	tasks,
} from '#/db/schema';
import { failureOf } from '#test/db-roles';
import { createProject } from '#test/projects';
import { createTestApp, type TestApp } from '#test/test-app';
import { type Route, type SignedIn, answerOf, signedIn, write, writeRequest } from '#test/users';

const EVIL_ORIGIN = 'https://evil.example';

const DONE = { status: 204 };
const UNAUTHENTICATED = { body: { error: 'unauthenticated' }, status: 401 };
const FORBIDDEN = { body: { error: 'forbidden' }, status: 403 };
const NOT_FOUND = { body: { error: 'not_found' }, status: 404 };
const INVALID = { body: { error: 'invalid_request' }, status: 400 };
const ARCHIVED = { body: { error: 'project_archived' }, status: 409 };
const NAME_TAKEN = { body: { error: 'name_taken' }, status: 409 };
const LIMIT = { body: { error: 'limit_reached' }, status: 409 };
const USAGE = { body: { error: 'usage_changed' }, status: 409 };

type NewValue = Readonly<typeof customFieldValues.$inferInsert>;

interface Setup {
	readonly app: TestApp;
	readonly db: Db;
	/** Level `manage`, without `amounts.read`. */
	readonly admin: SignedIn;
	/** Level `manage`, with `amounts.read`. */
	readonly chair: SignedIn;
	/** Level `delete`. */
	readonly board: SignedIn;
	/** Level `write`. */
	readonly management: SignedIn;
	/** No access. */
	readonly staff: SignedIn;
	readonly id: string;
	/** Two tasks of the project and a sub-task of the first. */
	readonly task: string;
	readonly other: string;
	readonly subtask: string;
}

const fieldsOf = (projectId: string): string => `${API_PATHS.projects}/${projectId}/fields`;
// In capitals: an id counts in either case.
const field = (fieldId: string): string => `${API_PATHS.fields}/${fieldId.toUpperCase()}`;
const optionsOf = (fieldId: string): string => `${field(fieldId)}/options`;
const option = (optionId: string): string => `${API_PATHS.fieldOptions}/${optionId.toUpperCase()}`;

/**
 * @param setup - The app.
 * @param route - The method and the path.
 * @param body - What to send.
 * @param person - Who sends it.
 * @returns The answer.
 */
// oxlint-disable-next-line max-params -- where, what and who
async function send(
	setup: Setup,
	route: Route,
	body: object,
	person: SignedIn = setup.chair,
): Promise<request.Response> {
	return write(setup.app, person.cookie, route).send(body);
}

/**
 * @param args - What `send` takes.
 * @returns The status and the body of its answer.
 */
async function answer(...args: Readonly<Parameters<typeof send>>): Promise<unknown> {
	return answerOf(await send(...args));
}

/**
 * @param setup - The app.
 * @param name - The name of a new field.
 * @param type - Its type.
 * @returns Its id.
 */
async function addField(setup: Setup, name: string, type: FieldType = 'text'): Promise<string> {
	const res = await send(setup, ['post', fieldsOf(setup.id)], { name, type });
	return createdResponseSchema.parse(res.body).id;
}

/**
 * @param setup - The app.
 * @param fieldId - A choice field.
 * @param name - The name of a new option.
 * @returns Its id.
 */
async function addOption(setup: Setup, fieldId: string, name: string): Promise<string> {
	const res = await send(setup, ['post', optionsOf(fieldId)], { name });
	return createdResponseSchema.parse(res.body).id;
}

/**
 * @param setup - The app.
 * @param cookie - The session, or null for none.
 * @param projectId - A project.
 * @returns The answer to reading its fields.
 */
async function read(
	setup: Setup,
	cookie: string | null,
	projectId = setup.id,
): Promise<request.Response> {
	const get = request(setup.app.getHttpServer()).get(fieldsOf(projectId));
	return cookie === null ? get : get.set('Cookie', cookie);
}

/**
 * @param setup - The app.
 * @param person - Who reads.
 * @returns The fields of the project, as the api answers them.
 */
async function list(setup: Setup, person: SignedIn = setup.chair): Promise<ProjectField[]> {
	const res = await read(setup, person.cookie);
	return projectFieldsResponseSchema.parse(res.body).fields;
}

/**
 * @param setup - The app.
 * @returns The names and places of all fields as stored, in order.
 */
async function storedFields(setup: Setup): Promise<[string, number][]> {
	const rows = await setup.db.select().from(customFields).orderBy(asc(customFields.position));
	return rows.map(({ name, position }) => [name, position]);
}

/**
 * @param setup - The app.
 * @returns The names and places of all options as stored, in order.
 */
async function storedOptions(setup: Setup): Promise<[string, number][]> {
	const rows = await setup.db
		.select()
		.from(customFieldOptions)
		.orderBy(asc(customFieldOptions.position));
	return rows.map(({ name, position }) => [name, position]);
}

/**
 * @param setup - The app.
 * @param values - Values to store, past the api.
 */
async function store(setup: Setup, ...values: readonly NewValue[]): Promise<void> {
	await setup.db.insert(customFieldValues).values([...values]);
}

/**
 * @param setup - The app.
 * @returns The task of every stored value.
 */
async function tasksWithValue(setup: Setup): Promise<string[]> {
	const rows = await setup.db.select().from(customFieldValues);
	return rows.map(({ taskId }) => taskId);
}

/**
 * @param setup - The app.
 * @returns Every change of an amount in the audit history.
 */
async function amountEntries(setup: Setup): Promise<(typeof auditEntries.$inferSelect)[]> {
	return setup.db
		.select()
		.from(auditEntries)
		.where(eq(auditEntries.action, 'task.amount_changed'))
		.orderBy(asc(auditEntries.id));
}

/**
 * @param ids - What the routes are about.
 * @param ids.projectId - A project.
 * @param ids.fieldId - A choice field.
 * @param ids.optionId - An option of it.
 * @returns Every route that changes fields, with a valid body.
 */
function writeRoutes(ids: {
	readonly projectId: string;
	readonly fieldId: string;
	readonly optionId: string;
}): { body: object; route: Route }[] {
	const { fieldId, optionId, projectId } = ids;
	return [
		{ body: { name: 'Neu', type: 'text' }, route: ['post', fieldsOf(projectId)] },
		{ body: { name: 'Anders' }, route: ['patch', field(fieldId)] },
		{ body: { name: 'Neu' }, route: ['post', optionsOf(fieldId)] },
		{ body: { name: 'Anders' }, route: ['patch', option(optionId)] },
		{ body: { used: 0 }, route: ['delete', option(optionId)] },
		{ body: { used: 0 }, route: ['delete', field(fieldId)] },
	];
}

describe('the fields of a project', () => {
	let app: TestApp | undefined;
	let setup: Setup;

	beforeEach(async () => {
		app = await createTestApp();
		const db = app.get<Db>(DB);
		const admin = await signedIn(app);
		const chair = await signedIn(app, { name: 'Vera Vorsitz', roles: ['admin', 'board'] });
		const board = await signedIn(app, { name: 'Erika Beispiel', roles: ['board'] });
		const management = await signedIn(app, {
			name: 'Hans Verwalter',
			roles: ['property_management'],
		});
		const staff = await signedIn(app, { name: 'Paula Probe', roles: ['house_staff'] });
		const id = await createProject(app, admin.cookie, 'Dachsanierung');
		const [section] = await db.select().from(sections).where(eq(sections.projectId, id));
		const base = { createdBy: admin.id, projectId: id };
		const [task, other] = await db
			.insert(tasks)
			.values([
				{ ...base, name: 'Rinne', position: 0, sectionId: section.id },
				{ ...base, name: 'Ziegel', position: 1, sectionId: section.id },
			])
			.returning({ id: tasks.id });
		const [subtask] = await db
			.insert(tasks)
			.values({ ...base, name: 'Gerüst', parentId: task.id, position: 0 })
			.returning({ id: tasks.id });
		setup = {
			admin,
			app,
			board,
			chair,
			db,
			id,
			management,
			other: other.id,
			staff,
			subtask: subtask.id,
			task: task.id,
		};
	});

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('creates a field of every type, each after the last', async () => {
		await expect(list(setup)).resolves.toStrictEqual([]);

		for (const type of FIELD_TYPES) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			await addField(setup, ` Feld ${type} `, type);
		}

		await expect(list(setup)).resolves.toMatchObject(
			FIELD_TYPES.map((type) => ({ name: `Feld ${type}`, options: [], type, used: 0 })),
		);
		await expect(storedFields(setup)).resolves.toStrictEqual(
			FIELD_TYPES.map((type, position) => [`Feld ${type}`, position]),
		);
	});

	it('counts the tasks and sub-tasks with a value, per field and per option', async () => {
		const maker = await addField(setup, 'Hersteller');
		const state = await addField(setup, 'Zustand', 'choice');
		const good = await addOption(setup, state, 'Gut');
		const bad = await addOption(setup, state, 'Schlecht');
		await store(
			setup,
			{ fieldId: maker, taskId: setup.task, text: 'Muster GmbH' },
			{ fieldId: maker, taskId: setup.subtask, text: 'Muster GmbH' },
			{ fieldId: state, optionId: bad, taskId: setup.task },
			{ fieldId: state, optionId: bad, taskId: setup.other },
			{ fieldId: state, optionId: good, taskId: setup.subtask },
		);

		await expect(list(setup)).resolves.toStrictEqual([
			{ id: maker, name: 'Hersteller', options: [], type: 'text', used: 2 },
			{
				id: state,
				name: 'Zustand',
				options: [
					{ id: good, name: 'Gut', used: 1 },
					{ id: bad, name: 'Schlecht', used: 2 },
				],
				type: 'choice',
				used: 3,
			},
		]);
	});

	it('shows an amount field by name and type to those who may not see amounts', async () => {
		const costs = await addField(setup, 'Kosten', 'amount');
		const shown = { id: costs, name: 'Kosten', options: [], type: 'amount' };

		// Neither an unused nor a used field says so.
		await expect(list(setup, setup.admin)).resolves.toStrictEqual([{ ...shown, used: null }]);

		await store(setup, { cents: 12_345, fieldId: costs, taskId: setup.task });

		await expect(list(setup, setup.admin)).resolves.toStrictEqual([{ ...shown, used: null }]);
		await expect(list(setup, setup.chair)).resolves.toStrictEqual([{ ...shown, used: 1 }]);
	});

	it('renames and reorders fields, keeping the positions without gaps', async () => {
		await addField(setup, 'A');
		await addField(setup, 'B');
		const third = await addField(setup, 'C');

		await expect(send(setup, ['patch', field(third)], { index: 0 })).resolves.toMatchObject(DONE);
		await expect(storedFields(setup)).resolves.toStrictEqual([
			['C', 0],
			['A', 1],
			['B', 2],
		]);

		// Past the end is the end.
		await expect(
			send(setup, ['patch', field(third)], { index: 99, name: 'Zuletzt' }),
		).resolves.toMatchObject(DONE);
		await expect(storedFields(setup)).resolves.toStrictEqual([
			['A', 0],
			['B', 1],
			['Zuletzt', 2],
		]);
	});

	it('takes no name twice in a project, whatever its case', async () => {
		const maker = await addField(setup, 'Hersteller');
		const costs = await addField(setup, 'Kosten', 'amount');
		const again = await send(setup, ['post', fieldsOf(setup.id)], {
			name: 'HERSTELLER',
			type: 'number',
		});
		const renamed = await send(setup, ['patch', field(costs)], { index: 0, name: 'HERSTELLER' });

		expect(answerOf(again)).toStrictEqual(NAME_TAKEN);
		expect(answerOf(renamed)).toStrictEqual(NAME_TAKEN);
		await expect(storedFields(setup)).resolves.toStrictEqual([
			['Hersteller', 0],
			['Kosten', 1],
		]);

		// Its own name in another case is free.
		await expect(
			send(setup, ['patch', field(maker)], { name: 'HERSTELLER' }),
		).resolves.toMatchObject(DONE);

		const garden = await createProject(setup.app, setup.admin.cookie, 'Garten');

		await expect(
			send(setup, ['post', fieldsOf(garden)], { name: 'Hersteller', type: 'text' }),
		).resolves.toMatchObject({ status: 201 });
	});

	it('stops at the most fields of a project', async () => {
		const fields = Array.from({ length: MAX_FIELDS - 1 }, (_, position) => ({
			name: `Feld ${String(position)}`,
			position,
			projectId: setup.id,
			type: 'text' as const,
		}));
		await setup.db.insert(customFields).values(fields);
		await addField(setup, 'Das letzte');

		const res = await send(setup, ['post', fieldsOf(setup.id)], { name: 'Zu viel', type: 'text' });

		expect(answerOf(res)).toStrictEqual(LIMIT);
		await expect(storedFields(setup)).resolves.toHaveLength(MAX_FIELDS);
	});

	it('deletes a field with its values and closes the gap', async () => {
		const first = await addField(setup, 'A');
		const second = await addField(setup, 'B');
		await store(
			setup,
			{ fieldId: first, taskId: setup.task, text: 'x' },
			{ fieldId: second, taskId: setup.other, text: 'y' },
		);

		await expect(send(setup, ['delete', field(first)], { used: 1 })).resolves.toMatchObject(DONE);
		await expect(storedFields(setup)).resolves.toStrictEqual([['B', 0]]);
		await expect(tasksWithValue(setup)).resolves.toStrictEqual([setup.other]);
		await expect(amountEntries(setup)).resolves.toStrictEqual([]);
		await expect(answer(setup, ['delete', field(first)], { used: 0 })).resolves.toStrictEqual(
			NOT_FOUND,
		);
	});

	it('deletes nothing when more tasks have a value than the person confirmed', async () => {
		const state = await addField(setup, 'Zustand', 'choice');
		const good = await addOption(setup, state, 'Gut');
		await store(
			setup,
			{ fieldId: state, optionId: good, taskId: setup.task },
			{ fieldId: state, optionId: good, taskId: setup.subtask },
		);

		for (const used of [0, 1, null]) {
			for (const url of [field(state), option(good)]) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				await expect(answer(setup, ['delete', url], { used })).resolves.toStrictEqual(USAGE);
			}
		}

		await expect(tasksWithValue(setup)).resolves.toHaveLength(2);
		await expect(storedOptions(setup)).resolves.toStrictEqual([['Gut', 0]]);

		// Fewer than confirmed is fine.
		await expect(send(setup, ['delete', option(good)], { used: 3 })).resolves.toMatchObject(DONE);
		await expect(send(setup, ['delete', field(state)], { used: 3 })).resolves.toMatchObject(DONE);
	});

	it('takes no unknown number for a field whose number the person may read', async () => {
		const maker = await addField(setup, 'Hersteller');
		const costs = await addField(setup, 'Kosten', 'amount');

		for (const id of [maker, costs]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			await expect(answer(setup, ['delete', field(id)], { used: null })).resolves.toStrictEqual(
				USAGE,
			);
		}

		await expect(storedFields(setup)).resolves.toHaveLength(2);
	});

	it('records every amount that goes with its field', async () => {
		const costs = await addField(setup, 'Kosten', 'amount');
		const offer = await addField(setup, 'Angebot', 'amount');
		await store(
			setup,
			{ cents: 123_456, fieldId: costs, taskId: setup.task },
			{ cents: -500, fieldId: costs, taskId: setup.subtask },
			{ cents: 99, fieldId: offer, taskId: setup.task },
		);

		await expect(send(setup, ['delete', field(costs)], { used: 2 })).resolves.toMatchObject(DONE);

		const entries = await amountEntries(setup);
		const entry = {
			actorId: setup.chair.id,
			projectId: setup.id,
			reason: null,
			subjectType: 'task',
		};

		expect(entries).toHaveLength(2);
		expect(entries).toStrictEqual(
			expect.arrayContaining([
				expect.objectContaining({
					...entry,
					data: { after: null, before: 123_456, field: costs },
					subjectId: setup.task,
				}),
				expect.objectContaining({
					...entry,
					data: { after: null, before: -500, field: costs },
					subjectId: setup.subtask,
				}),
			]),
		);
		await expect(tasksWithValue(setup)).resolves.toStrictEqual([setup.task]);
	});

	it('keeps an amount field from those who may not see amounts, whatever they confirm', async () => {
		const costs = await addField(setup, 'Kosten', 'amount');
		const remove = async (used: number | null): Promise<unknown> =>
			answer(setup, ['delete', field(costs)], { used }, setup.admin);

		// The answer does not tell whether a task has an amount.
		for (const used of [null, 0, 1, 2]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			await expect(remove(used)).resolves.toStrictEqual(FORBIDDEN);
		}

		await store(setup, { cents: 12_345, fieldId: costs, taskId: setup.task });

		for (const used of [null, 0, 1, 2]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			await expect(remove(used)).resolves.toStrictEqual(FORBIDDEN);
		}

		await expect(storedFields(setup)).resolves.toStrictEqual([['Kosten', 0]]);
		await expect(tasksWithValue(setup)).resolves.toStrictEqual([setup.task]);
		await expect(amountEntries(setup)).resolves.toStrictEqual([]);
	});

	it('adds, renames, reorders and deletes options without gaps', async () => {
		const state = await addField(setup, 'Zustand', 'choice');
		await addOption(setup, state, ' Gut ');
		const medium = await addOption(setup, state, 'Mittel');
		const bad = await addOption(setup, state, 'Schlecht');

		await expect(
			send(setup, ['patch', option(bad)], { index: 0, name: 'Defekt' }),
		).resolves.toMatchObject(DONE);
		await expect(storedOptions(setup)).resolves.toStrictEqual([
			['Defekt', 0],
			['Gut', 1],
			['Mittel', 2],
		]);

		await expect(send(setup, ['patch', option(bad)], { index: 99 })).resolves.toMatchObject(DONE);
		await expect(send(setup, ['delete', option(medium)], { used: 0 })).resolves.toMatchObject(DONE);
		await expect(storedOptions(setup)).resolves.toStrictEqual([
			['Gut', 0],
			['Defekt', 1],
		]);
	});

	it('takes no option twice in a field, whatever its case', async () => {
		const state = await addField(setup, 'Zustand', 'choice');
		const urgency = await addField(setup, 'Dringlichkeit', 'choice');
		await addOption(setup, state, 'Gut');
		const bad = await addOption(setup, state, 'Schlecht');

		await expect(answer(setup, ['post', optionsOf(state)], { name: 'GUT' })).resolves.toStrictEqual(
			NAME_TAKEN,
		);
		await expect(answer(setup, ['patch', option(bad)], { name: 'gut' })).resolves.toStrictEqual(
			NAME_TAKEN,
		);
		await expect(send(setup, ['patch', option(bad)], { name: 'SCHLECHT' })).resolves.toMatchObject(
			DONE,
		);
		await expect(addOption(setup, urgency, 'Gut')).resolves.toBeTypeOf('string');
	});

	it('stops at the most options of a field', async () => {
		const state = await addField(setup, 'Zustand', 'choice');
		const options = Array.from({ length: MAX_OPTIONS - 1 }, (_, position) => ({
			fieldId: state,
			name: `Option ${String(position)}`,
			position,
		}));
		await setup.db.insert(customFieldOptions).values(options);
		await addOption(setup, state, 'Die letzte');

		await expect(
			answer(setup, ['post', optionsOf(state)], { name: 'Zu viel' }),
		).resolves.toStrictEqual(LIMIT);
	});

	it('empties only the values of a deleted option', async () => {
		const state = await addField(setup, 'Zustand', 'choice');
		const good = await addOption(setup, state, 'Gut');
		const bad = await addOption(setup, state, 'Schlecht');
		await store(
			setup,
			{ fieldId: state, optionId: good, taskId: setup.task },
			{ fieldId: state, optionId: bad, taskId: setup.other },
		);

		await expect(send(setup, ['delete', option(good)], { used: 1 })).resolves.toMatchObject(DONE);
		await expect(tasksWithValue(setup)).resolves.toStrictEqual([setup.other]);
	});

	it('deletes a choice field with its options and values', async () => {
		const state = await addField(setup, 'Zustand', 'choice');
		const urgency = await addField(setup, 'Dringlichkeit', 'choice');
		const good = await addOption(setup, state, 'Gut');
		const high = await addOption(setup, urgency, 'Hoch');
		await store(
			setup,
			{ fieldId: state, optionId: good, taskId: setup.task },
			{ fieldId: urgency, optionId: high, taskId: setup.other },
		);

		await expect(send(setup, ['delete', field(state)], { used: 1 })).resolves.toMatchObject(DONE);
		await expect(storedFields(setup)).resolves.toStrictEqual([['Dringlichkeit', 0]]);
		await expect(storedOptions(setup)).resolves.toStrictEqual([['Hoch', 0]]);
		await expect(tasksWithValue(setup)).resolves.toStrictEqual([setup.other]);
	});

	it.each(FIELD_TYPES.filter((type) => type !== 'choice'))(
		'gives a field of the type %s no options',
		async (type) => {
			const id = await addField(setup, 'Feld', type);

			await expect(answer(setup, ['post', optionsOf(id)], { name: 'Gut' })).resolves.toStrictEqual(
				INVALID,
			);
			await expect(storedOptions(setup)).resolves.toStrictEqual([]);
		},
	);

	it('refuses invalid input', async () => {
		const state = await addField(setup, 'Zustand', 'choice');
		const good = await addOption(setup, state, 'Gut');
		const cases: [Route, object][] = [
			[['post', fieldsOf(setup.id)], { name: ' ', type: 'text' }],
			[['post', fieldsOf(setup.id)], { name: 'Formel', type: 'formula' }],
			[['post', fieldsOf('abc')], { name: 'Neu', type: 'text' }],
			[['patch', field(state)], {}],
			[['patch', field(state)], { type: 'text' }],
			[['patch', field('abc')], { name: 'Neu' }],
			[['delete', field(state)], {}],
			[['delete', field(state)], { used: -1 }],
			[['post', optionsOf(state)], { name: 'a\u0000b' }],
			[['patch', option(good)], { index: -1 }],
			[['delete', option(good)], {}],
			[['delete', option('abc')], { used: 0 }],
		];

		for (const [route, body] of cases) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			await expect(answer(setup, route, body)).resolves.toStrictEqual(INVALID);
		}

		await expect(storedFields(setup)).resolves.toStrictEqual([['Zustand', 0]]);
		await expect(storedOptions(setup)).resolves.toStrictEqual([['Gut', 0]]);
	});

	describe('who may manage them', () => {
		let routes: ReturnType<typeof writeRoutes>;
		let before: ProjectField[];

		beforeEach(async () => {
			const fieldId = await addField(setup, 'Zustand', 'choice');
			const optionId = await addOption(setup, fieldId, 'Gut');
			routes = writeRoutes({ fieldId, optionId, projectId: setup.id });
			before = await list(setup);
		});

		it('needs a session', async () => {
			expect(answerOf(await read(setup, null))).toStrictEqual(UNAUTHENTICATED);

			for (const { body, route } of routes) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const res = await writeRequest(setup.app, ...route).send(body);

				expect(answerOf(res)).toStrictEqual(UNAUTHENTICATED);
			}

			await expect(list(setup)).resolves.toStrictEqual(before);
		});

		it('refuses a write from another origin', async () => {
			for (const { body, route } of routes) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const res = await write(setup.app, setup.chair.cookie, route)
					.set('Origin', EVIL_ORIGIN)
					.send(body);

				expect(answerOf(res)).toStrictEqual(FORBIDDEN);
			}

			await expect(list(setup)).resolves.toStrictEqual(before);
		});

		it('needs manage, for reading too', async () => {
			for (const person of [setup.board, setup.management]) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await read(setup, person.cookie))).toStrictEqual(FORBIDDEN);

				for (const { body, route } of routes) {
					// oxlint-disable-next-line no-await-in-loop -- one after another
					await expect(answer(setup, route, body, person)).resolves.toStrictEqual(FORBIDDEN);
				}
			}

			await expect(list(setup)).resolves.toStrictEqual(before);
		});

		it('answers 404 alike for what is unknown and what is in a hidden project', async () => {
			const unknown = {
				fieldId: randomUUID(),
				optionId: randomUUID(),
				projectId: randomUUID(),
			};

			expect(answerOf(await read(setup, setup.staff.cookie))).toStrictEqual(NOT_FOUND);
			expect(answerOf(await read(setup, setup.chair.cookie, unknown.projectId))).toStrictEqual(
				NOT_FOUND,
			);

			for (const { body, route } of routes) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				await expect(answer(setup, route, body, setup.staff)).resolves.toStrictEqual(NOT_FOUND);
			}
			for (const { body, route } of writeRoutes(unknown)) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				await expect(answer(setup, route, body)).resolves.toStrictEqual(NOT_FOUND);
			}

			await expect(list(setup)).resolves.toStrictEqual(before);
		});

		it('shows the fields of an archived project and changes none', async () => {
			await send(setup, ['post', `${API_PATHS.projects}/${setup.id}/archive`], {});

			for (const { body, route } of routes) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				await expect(answer(setup, route, body)).resolves.toStrictEqual(ARCHIVED);
			}

			await expect(list(setup)).resolves.toStrictEqual(before);
		});
	});

	describe('in the database', () => {
		it('refuses a value of an option of another field', async () => {
			const state = await addField(setup, 'Zustand', 'choice');
			const urgency = await addField(setup, 'Dringlichkeit', 'choice');
			const high = await addOption(setup, urgency, 'Hoch');

			await expect(
				failureOf(async () => store(setup, { fieldId: state, optionId: high, taskId: setup.task })),
			).resolves.toContain('foreign key');
		});

		it('refuses a value of no kind or of two, and a second one of a field', async () => {
			const maker = await addField(setup, 'Hersteller');
			const value = { fieldId: maker, taskId: setup.task };

			await expect(failureOf(async () => store(setup, value))).resolves.toContain(
				'custom_field_values_value_check',
			);
			await expect(
				failureOf(async () => store(setup, { ...value, cents: 1, text: 'x' })),
			).resolves.toContain('custom_field_values_value_check');

			await store(setup, { ...value, text: 'x' });

			await expect(failureOf(async () => store(setup, { ...value, text: 'y' }))).resolves.toContain(
				'unique',
			);
		});

		it('refuses an unknown type', async () => {
			// Raw SQL: the type of the table already refuses it.
			const insert = sql`insert into custom_fields (project_id, name, type, position)
				values (${setup.id}, 'Formel', 'formula', 0)`;

			await expect(failureOf(async () => setup.db.execute(insert))).resolves.toContain(
				'custom_fields_type_check',
			);
		});

		it('keeps a provider that a task names', async () => {
			const company = await addField(setup, 'Firma', 'provider');
			const [provider] = await setup.db
				.insert(serviceProviders)
				.values({ company: 'Muster Dachbau', createdBy: setup.chair.id })
				.returning({ id: serviceProviders.id });
			await store(setup, { fieldId: company, providerId: provider.id, taskId: setup.task });

			await expect(
				failureOf(async () =>
					setup.db.delete(serviceProviders).where(eq(serviceProviders.id, provider.id)),
				),
			).resolves.toContain('foreign key');
		});

		it('drops the values with their task', async () => {
			const maker = await addField(setup, 'Hersteller');
			await store(
				setup,
				{ fieldId: maker, taskId: setup.subtask, text: 'x' },
				{ fieldId: maker, taskId: setup.other, text: 'y' },
			);

			await setup.db.delete(tasks).where(eq(tasks.id, setup.task));

			await expect(tasksWithValue(setup)).resolves.toStrictEqual([setup.other]);
		});
	});

	it('names a field in the history of a task while it exists, and never an amount field', async () => {
		const maker = await addField(setup, 'Hersteller');
		const costs = await addField(setup, 'Kosten', 'amount');
		const event = {
			actorId: setup.chair.id,
			kind: 'field' as const,
			projectId: setup.id,
			taskId: setup.task,
		};
		await setup.db.insert(taskEvents).values([
			{ ...event, data: { field: maker } },
			{ ...event, data: { field: costs } },
			{ ...event, data: {}, kind: 'completed' },
		]);
		const history = async (): Promise<unknown> => {
			const res = await request(setup.app.getHttpServer())
				.get(`${API_PATHS.tasks}/${setup.task}`)
				.set('Cookie', setup.chair.cookie);
			return taskDetailSchema
				.parse(res.body)
				.history.map(({ fieldName, kind }) => [kind, fieldName]);
		};

		await expect(history()).resolves.toStrictEqual([
			['field', 'Hersteller'],
			['field', null],
			['completed', undefined],
		]);

		await send(setup, ['delete', field(maker)], { used: 0 });

		await expect(history()).resolves.toStrictEqual([
			['field', null],
			['field', null],
			['completed', undefined],
		]);
	});
});
