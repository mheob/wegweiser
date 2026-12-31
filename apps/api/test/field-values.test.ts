import { randomUUID } from 'node:crypto';

import {
	type AccessLevel,
	API_PATHS,
	createdResponseSchema,
	FIELD_TYPES,
	type FieldType,
	type SetFieldValueRequest,
	type TaskDetail,
	type TaskField,
	taskDetailSchema,
} from '@wegweiser/shared';
import { asc, eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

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
	rawAnswerOf,
	signedIn,
	write,
	writeRequest,
} from '#test/users';

const EVIL_ORIGIN = 'https://evil.example';

const DONE = { body: {}, status: 204 };
const UNAUTHENTICATED = { body: { error: 'unauthenticated' }, status: 401 };
const FORBIDDEN = { body: { error: 'forbidden' }, status: 403 };
const NOT_FOUND = { body: { error: 'not_found' }, status: 404 };
const INVALID = { body: { error: 'invalid_request' }, status: 400 };
const ARCHIVED = { body: { error: 'project_archived' }, status: 409 };
const NOT_ASSIGNABLE = { body: { error: 'not_assignable' }, status: 409 };
const FAILED = { body: { error: 'internal_error' }, status: 500 };

// Digits that no id, date or count of an answer holds by chance.
const CENTS = 987_654_321;
const PHONE = '+49 800 5550100';
const EMAIL = 'dachbau@example.org';

interface Setup {
	readonly app: TestApp;
	readonly db: Db;
	/** Level `manage`, without `amounts.read`. */
	readonly admin: SignedIn;
	/** Level `delete`, with `amounts.read`. */
	readonly board: SignedIn;
	/** Level `write`, with `amounts.read`. */
	readonly management: SignedIn;
	/** No access until an exception gives it, and never `amounts.read`. */
	readonly staff: SignedIn;
	readonly id: string;
	readonly section: string;
	/** Two tasks of the project and a sub-task of the first. */
	readonly task: string;
	readonly other: string;
	readonly subtask: string;
	/** A field per type, in the reverse order of `FIELD_TYPES`. */
	readonly fields: Readonly<Record<FieldType, string>>;
	/** The options of the choice field. */
	readonly good: string;
	readonly bad: string;
	readonly provider: string;
}

const taskPath = (taskId: string): string => `${API_PATHS.tasks}/${taskId}`;
// In capitals: an id counts in either case.
const valueRoute = (taskId: string, fieldId: string): Route => [
	'put',
	`${taskPath(taskId.toUpperCase())}/fields/${fieldId.toUpperCase()}`,
];

/**
 * @param setup - The app.
 * @param route - The task and the field.
 * @param body - What to send.
 * @param person - Who sends it.
 * @returns The answer.
 */
// oxlint-disable-next-line max-params -- where, what and who
async function send(
	setup: Setup,
	route: Route,
	body: object,
	person: SignedIn = setup.management,
): Promise<request.Response> {
	return write(setup.app, person.cookie, route).send(body);
}

/**
 * @param setup - The app.
 * @param taskId - A task.
 * @param value - The type and the value for the field of that type.
 * @param person - Who sets it.
 * @returns The status and the body of the answer.
 */
// oxlint-disable-next-line max-params -- where, what and who
async function set(
	setup: Setup,
	taskId: string,
	value: Readonly<SetFieldValueRequest>,
	person?: SignedIn,
): Promise<unknown> {
	const route = valueRoute(taskId, setup.fields[value.type]);
	return answerOf(await send(setup, route, value, person));
}

/**
 * Sets a value that must be taken.
 *
 * @param args - What `set` takes.
 */
async function put(...args: Readonly<Parameters<typeof set>>): Promise<void> {
	await expect(set(...args)).resolves.toStrictEqual(DONE);
}

/**
 * @param value - In cents, or null.
 * @returns What sets an amount.
 */
function amountOf(value: number | null): SetFieldValueRequest {
	return { type: 'amount', value };
}

/**
 * @param setup - The app.
 * @returns A value for every type.
 */
function examples(setup: Setup): SetFieldValueRequest[] {
	return [
		{ type: 'text', value: 'Muster GmbH' },
		{ type: 'number', value: '12.5' },
		{ type: 'amount', value: CENTS },
		{ type: 'date', value: '2027-03-01' },
		{ type: 'choice', value: setup.bad },
		{ type: 'person', value: setup.board.id },
		{ type: 'provider', value: setup.provider },
	];
}

/**
 * @param setup - The app.
 * @param taskId - A task that gets a value in every field.
 */
async function fill(setup: Setup, taskId: string): Promise<void> {
	for (const value of examples(setup)) {
		// oxlint-disable-next-line no-await-in-loop -- one after another
		await expect(set(setup, taskId, value)).resolves.toStrictEqual(DONE);
	}
}

/**
 * @param setup - The app.
 * @param taskId - A task.
 * @param person - Who reads.
 * @returns The answer.
 */
async function read(
	setup: Setup,
	taskId: string,
	person: SignedIn = setup.management,
): Promise<request.Response> {
	return request(setup.app.getHttpServer()).get(taskPath(taskId)).set('Cookie', person.cookie);
}

/**
 * @param args - What `read` takes.
 * @returns The task.
 */
async function detail(...args: Readonly<Parameters<typeof read>>): Promise<TaskDetail> {
	const res = await read(...args);
	return taskDetailSchema.parse(res.body);
}

/**
 * @param task - A task.
 * @param task.fields - Its fields.
 * @returns The value per type.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the contract types are mutable
function valuesOf({ fields }: Pick<TaskDetail, 'fields'>): object {
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see above
	return Object.fromEntries(fields.map(({ type, value }: TaskField) => [type, value]));
}

/** What `valuesOf` returns for a task without values. */
const EMPTY = Object.fromEntries(FIELD_TYPES.map((type) => [type, null]));

/**
 * @param setup - The app.
 * @returns Every change of an amount in the audit history, oldest first.
 */
async function amountEntries(setup: Setup): Promise<(typeof auditEntries.$inferSelect)[]> {
	return setup.db
		.select()
		.from(auditEntries)
		.where(eq(auditEntries.action, 'task.amount_changed'))
		.orderBy(asc(auditEntries.id));
}

/**
 * @param setup - The app.
 * @param taskId - A task.
 * @returns What the task's history stores, oldest first.
 */
async function events(setup: Setup, taskId: string): Promise<unknown[]> {
	return setup.db
		.select({ actorId: taskEvents.actorId, data: taskEvents.data, kind: taskEvents.kind })
		.from(taskEvents)
		.where(eq(taskEvents.taskId, taskId))
		.orderBy(asc(taskEvents.id));
}

/**
 * @param setup - The app.
 * @returns The number of stored values.
 */
async function valueCount(setup: Setup): Promise<number> {
	return setup.db.$count(customFieldValues);
}

/**
 * @param setup - The app.
 * @param staff - The exception of the Hauspersonal, or none.
 * @param board - The level of the Beirat.
 */
async function setRights(
	setup: Setup,
	staff: AccessLevel | null,
	board: AccessLevel = 'delete',
): Promise<void> {
	const route: Route = ['put', `${API_PATHS.projects}/${setup.id}/rights`];
	const body = {
		people: staff === null ? [] : [{ id: setup.staff.id, level: staff }],
		roles: { board, property_management: 'write' },
	};

	expect(answerOf(await send(setup, route, body, setup.admin))).toStrictEqual(DONE);
}

/**
 * @param setup - The app.
 * @param at - When the provider was archived, or null.
 */
async function setArchived(setup: Setup, at: Readonly<Date> | null): Promise<void> {
	await setup.db
		.update(serviceProviders)
		.set({ archivedAt: at })
		.where(eq(serviceProviders.id, setup.provider));
}

/**
 * Lets every insert into a table fail from now on.
 *
 * @param setup - The app.
 * @param table - The table.
 */
async function refuseInserts(setup: Setup, table: string): Promise<void> {
	await asOwner(setup.db, async () =>
		setup.db.execute(sql.raw(`revoke insert on ${table} from wegweiser_app`)),
	);
}

/**
 * @param setup - The app.
 * @param taskId - The task to delete.
 * @param person - Who deletes it.
 * @returns The answer.
 */
async function remove(setup: Setup, taskId: string, person: SignedIn): Promise<request.Response> {
	return send(setup, ['delete', taskPath(taskId)], {}, person);
}

/**
 * @param setup - The app.
 * @param taskId - The task to copy into its section.
 * @param person - Who copies.
 * @returns The answer.
 */
async function duplicate(
	setup: Setup,
	taskId: string,
	person: SignedIn = setup.management,
): Promise<request.Response> {
	const route: Route = ['post', `${taskPath(taskId)}/duplicate`];
	return send(setup, route, { sectionId: setup.section }, person);
}

/**
 * @param args - What `duplicate` takes.
 * @returns The copy, as someone with `amounts.read` sees it.
 */
async function copyOf(...args: Readonly<Parameters<typeof duplicate>>): Promise<TaskDetail> {
	const res = await duplicate(...args);
	return detail(args[0], createdResponseSchema.parse(res.body).id);
}

/**
 * @param app - The app.
 * @returns A project with tasks, a field per type and a provider.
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
	const stored = await db
		.insert(customFields)
		.values(
			FIELD_TYPES.map((type, index) => ({
				name: `Feld ${type}`,
				position: FIELD_TYPES.length - 1 - index,
				projectId: id,
				type,
			})),
		)
		.returning({ id: customFields.id, type: customFields.type });
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- one field per type
	const fields = Object.fromEntries(stored.map((row) => [row.type, row.id])) as Setup['fields'];
	const [bad, good] = await db
		.insert(customFieldOptions)
		.values([
			{ fieldId: fields.choice, name: 'Schlecht', position: 1 },
			{ fieldId: fields.choice, name: 'Gut', position: 0 },
		])
		.returning({ id: customFieldOptions.id });
	const [provider] = await db
		.insert(serviceProviders)
		.values({ company: 'Muster Dachbau', createdBy: board.id, email: EMAIL, phone: PHONE })
		.returning({ id: serviceProviders.id });
	return {
		admin,
		app,
		bad: bad.id,
		board,
		db,
		fields,
		good: good.id,
		id,
		management,
		other: other.id,
		provider: provider.id,
		section: section.id,
		staff,
		subtask: subtask.id,
		task: task.id,
	};
}

describe('the values of fields on tasks', () => {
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

	it.each(['task', 'subtask'] as const)('stores and empties every type on a %s', async (which) => {
		const taskId = setup[which];
		const shown = (type: FieldType, value: unknown): object => ({
			id: setup.fields[type],
			name: `Feld ${type}`,
			type,
			value,
		});
		const options = [
			{ id: setup.good, name: 'Gut' },
			{ id: setup.bad, name: 'Schlecht' },
		];
		const board = { active: true, id: setup.board.id, name: 'Erika Beispiel' };
		const provider = { archived: false, company: 'Muster Dachbau', id: setup.provider };
		await fill(setup, taskId);

		await expect(detail(setup, taskId)).resolves.toHaveProperty('fields', [
			shown('provider', provider),
			shown('person', board),
			{ ...shown('choice', setup.bad), options },
			shown('date', '2027-03-01'),
			shown('amount', CENTS),
			shown('number', '12.5'),
			shown('text', 'Muster GmbH'),
		]);
		// Only the task itself has them.
		expect(valuesOf(await detail(setup, setup.other))).toStrictEqual(EMPTY);

		for (const { type } of examples(setup)) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			await expect(set(setup, taskId, { type, value: null })).resolves.toStrictEqual(DONE);
		}

		expect(valuesOf(await detail(setup, taskId))).toStrictEqual(EMPTY);
		await expect(valueCount(setup)).resolves.toBe(0);
	});

	it.each(['0', '7', '100', '-100', '-0.5', '12.05', '0.000001', '-999999999999.999999'])(
		'shows the number %s as it was sent',
		async (value) => {
			await put(setup, setup.task, { type: 'number', value });

			expect(valuesOf(await detail(setup, setup.task))).toMatchObject({ number: value });

			// Also when it is compared: the same number again is no change.
			await put(setup, setup.task, { type: 'number', value });

			await expect(events(setup, setup.task)).resolves.toHaveLength(1);
		},
	);

	it('records who changed which field and never the value', async () => {
		await fill(setup, setup.task);
		await put(setup, setup.task, { type: 'text', value: null });
		const event = (type: FieldType): object => ({
			actorId: setup.management.id,
			data: { field: setup.fields[type] },
			kind: 'field',
		});

		await expect(events(setup, setup.task)).resolves.toStrictEqual(
			(['text', 'number', 'date', 'choice', 'person', 'provider', 'text'] as const).map((type) =>
				event(type),
			),
		);
	});

	it('writes nothing for the same value again', async () => {
		// Empty already.
		for (const { type } of examples(setup)) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			await expect(set(setup, setup.task, { type, value: null })).resolves.toStrictEqual(DONE);
		}

		await expect(events(setup, setup.task)).resolves.toStrictEqual([]);
		await expect(amountEntries(setup)).resolves.toStrictEqual([]);

		await fill(setup, setup.task);
		await fill(setup, setup.task);

		await expect(events(setup, setup.task)).resolves.toHaveLength(FIELD_TYPES.length - 1);
		await expect(amountEntries(setup)).resolves.toHaveLength(1);
	});

	it('takes only a value of the type of the field', async () => {
		for (const type of FIELD_TYPES) {
			for (const value of examples(setup).filter((example) => example.type !== type)) {
				const route = valueRoute(setup.task, setup.fields[type]);

				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await send(setup, route, value))).toStrictEqual(INVALID);
			}
		}

		await expect(valueCount(setup)).resolves.toBe(0);
	});

	it('refuses invalid input', async () => {
		const { fields, task } = setup;
		const cases: [Route, object][] = [
			[valueRoute(task, fields.text), {}],
			[valueRoute(task, fields.text), { type: 'text' }],
			[valueRoute(task, fields.text), { type: 'text', value: 'a\nb' }],
			[valueRoute(task, fields.number), { type: 'number', value: '12.50' }],
			[valueRoute(task, fields.amount), { type: 'amount', value: 1.5 }],
			[valueRoute(task, fields.date), { type: 'date', value: '2027-02-30' }],
			[valueRoute(task, fields.choice), { type: 'choice', value: 'Gut' }],
			[valueRoute(task, 'abc'), { type: 'text', value: 'x' }],
			[valueRoute('abc', fields.text), { type: 'text', value: 'x' }],
		];

		for (const [route, body] of cases) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			expect(answerOf(await send(setup, route, body))).toStrictEqual(INVALID);
		}

		await expect(valueCount(setup)).resolves.toBe(0);
	});

	it('knows only the fields of the project and the options of the field', async () => {
		const garden = await createProject(setup.app, setup.admin.cookie, 'Garten');
		const [foreign] = await setup.db
			.insert(customFields)
			.values({ name: 'Hersteller', position: 0, projectId: garden, type: 'text' })
			.returning({ id: customFields.id });
		const [second] = await setup.db
			.insert(customFields)
			.values({ name: 'Zustand', position: 9, projectId: setup.id, type: 'choice' })
			.returning({ id: customFields.id });
		const [option] = await setup.db
			.insert(customFieldOptions)
			.values({ fieldId: second.id, name: 'Hoch', position: 0 })
			.returning({ id: customFieldOptions.id });

		for (const fieldId of [foreign.id, randomUUID()]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await send(setup, valueRoute(setup.task, fieldId), { type: 'text', value: 'x' });

			expect(answerOf(res)).toStrictEqual(NOT_FOUND);
		}
		for (const value of [option.id, randomUUID()]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			await expect(set(setup, setup.task, { type: 'choice', value })).resolves.toStrictEqual(
				NOT_FOUND,
			);
		}

		await expect(valueCount(setup)).resolves.toBe(0);
	});

	describe('people', () => {
		it('takes only someone who can see the project', async () => {
			const gone = await signedIn(setup.app, { name: 'Gerd Gast', roles: ['board'] });
			await setup.db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, gone.id));

			for (const value of [setup.staff.id, gone.id, randomUUID()]) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				await expect(set(setup, setup.task, { type: 'person', value })).resolves.toStrictEqual(
					NOT_ASSIGNABLE,
				);
			}

			await expect(valueCount(setup)).resolves.toBe(0);
		});

		it('keeps and marks someone who lost access or was anonymized', async () => {
			const chosen = { type: 'person', value: setup.staff.id } as const;
			await setRights(setup, 'read');
			await put(setup, setup.task, chosen);
			await setRights(setup, null);

			expect(valuesOf(await detail(setup, setup.task))).toMatchObject({
				person: { active: false, id: setup.staff.id, name: 'Paula Probe' },
			});
			await expect(set(setup, setup.task, chosen)).resolves.toStrictEqual(DONE);

			const at = new Date();
			await setup.db
				.update(users)
				.set({ anonymizedAt: at, deactivatedAt: at })
				.where(eq(users.id, setup.staff.id));

			expect(valuesOf(await detail(setup, setup.task))).toMatchObject({
				person: { active: false, id: setup.staff.id, name: null },
			});
			await expect(set(setup, setup.task, chosen)).resolves.toStrictEqual(DONE);
		});
	});

	describe('providers', () => {
		it('takes none that is archived or gone', async () => {
			await setArchived(setup, new Date());

			for (const value of [setup.provider, randomUUID()]) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				await expect(set(setup, setup.task, { type: 'provider', value })).resolves.toStrictEqual(
					NOT_ASSIGNABLE,
				);
			}

			await expect(valueCount(setup)).resolves.toBe(0);
		});

		it('keeps and marks one that was archived', async () => {
			const chosen = { type: 'provider', value: setup.provider } as const;
			await put(setup, setup.task, chosen);
			await setArchived(setup, new Date());

			expect(valuesOf(await detail(setup, setup.task))).toMatchObject({
				provider: { archived: true, company: 'Muster Dachbau' },
			});
			await expect(set(setup, setup.task, chosen)).resolves.toStrictEqual(DONE);
		});

		it('never shows contact details, whoever reads', async () => {
			await fill(setup, setup.task);

			for (const person of [setup.admin, setup.board, setup.management]) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const { text } = await read(setup, setup.task, person);

				expect(text).toContain('Muster Dachbau');
				expect(text).not.toContain(PHONE);
				expect(text).not.toContain(EMAIL);
			}
		});
	});

	describe('who may set them', () => {
		const text = { type: 'text', value: 'x' } as const;

		it('needs a session and the own origin', async () => {
			const route = valueRoute(setup.task, setup.fields.text);
			const anonymous = await writeRequest(setup.app, ...route).send(text);
			const foreign = await write(setup.app, setup.board.cookie, route)
				.set('Origin', EVIL_ORIGIN)
				.send(text);

			expect(answerOf(anonymous)).toStrictEqual(UNAUTHENTICATED);
			expect(answerOf(foreign)).toStrictEqual(FORBIDDEN);
			await expect(valueCount(setup)).resolves.toBe(0);
		});

		it('needs write, and hides the task from those without access', async () => {
			await expect(set(setup, setup.task, text, setup.staff)).resolves.toStrictEqual(NOT_FOUND);
			await expect(set(setup, randomUUID(), text)).resolves.toStrictEqual(NOT_FOUND);

			for (const level of ['read', 'comment'] as const) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				await setRights(setup, level);

				// oxlint-disable-next-line no-await-in-loop -- one after another
				await expect(set(setup, setup.task, text, setup.staff)).resolves.toStrictEqual(FORBIDDEN);
			}

			await expect(valueCount(setup)).resolves.toBe(0);

			await setRights(setup, 'write');

			await expect(set(setup, setup.task, text, setup.staff)).resolves.toStrictEqual(DONE);
		});

		it('gives nothing for the right to read amounts alone', async () => {
			await put(setup, setup.task, amountOf(CENTS));
			await setRights(setup, null, 'read');

			expect(valuesOf(await detail(setup, setup.task, setup.board))).toMatchObject({
				amount: CENTS,
			});
			await expect(set(setup, setup.task, amountOf(1), setup.board)).resolves.toStrictEqual(
				FORBIDDEN,
			);
			await expect(amountEntries(setup)).resolves.toHaveLength(1);
		});

		it('changes nothing in an archived project, and still shows the values', async () => {
			await fill(setup, setup.task);
			const before = await detail(setup, setup.task);
			await send(setup, ['post', `${API_PATHS.projects}/${setup.id}/archive`], {}, setup.admin);

			for (const { type } of examples(setup)) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				await expect(set(setup, setup.task, { type, value: null })).resolves.toStrictEqual(
					ARCHIVED,
				);
			}

			await expect(detail(setup, setup.task)).resolves.toStrictEqual({ ...before, archived: true });
		});
	});

	describe('amounts', () => {
		it('records every change with the old and the new value, and no event of the task', async () => {
			for (const value of [CENTS, 0, -500, null]) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				await put(setup, setup.subtask, amountOf(value));
			}

			const field = setup.fields.amount;
			const entry = {
				actorId: setup.management.id,
				correctsId: null,
				projectId: setup.id,
				reason: null,
				subjectId: setup.subtask,
				subjectType: 'task',
			};

			await expect(amountEntries(setup)).resolves.toMatchObject([
				{ ...entry, data: { after: CENTS, before: null, field } },
				{ ...entry, data: { after: 0, before: CENTS, field } },
				{ ...entry, data: { after: -500, before: 0, field } },
				{ ...entry, data: { after: null, before: -500, field } },
			]);
			await expect(events(setup, setup.subtask)).resolves.toStrictEqual([]);
		});

		it('shows the changes of the task with the present names', async () => {
			await put(setup, setup.task, amountOf(CENTS));
			await put(setup, setup.task, amountOf(200), setup.board);
			await put(setup, setup.other, amountOf(300));
			await setup.db
				.update(customFields)
				.set({ name: 'Kosten' })
				.where(eq(customFields.id, setup.fields.amount));
			await setup.db
				.update(users)
				.set({ name: 'Hanna Verwalter' })
				.where(eq(users.id, setup.management.id));
			const at = new Date();
			await setup.db
				.update(users)
				.set({ anonymizedAt: at, deactivatedAt: at })
				.where(eq(users.id, setup.board.id));
			const { amountHistory } = await detail(setup, setup.task);

			expect(amountHistory).toMatchObject([
				{
					actor: { active: true, id: setup.management.id, name: 'Hanna Verwalter' },
					after: CENTS,
					before: null,
					field: 'Kosten',
				},
				{
					actor: { active: false, id: setup.board.id, name: null },
					after: 200,
					before: CENTS,
					field: 'Kosten',
				},
			]);
		});

		it('keeps the changes of a deleted field, without its name', async () => {
			await put(setup, setup.task, amountOf(CENTS));
			await setup.db.delete(customFields).where(eq(customFields.id, setup.fields.amount));

			await expect(detail(setup, setup.task)).resolves.toMatchObject({
				amountHistory: [{ after: CENTS, before: null, field: null }],
			});
		});

		it('leaves no trace for people without the right', async () => {
			await setRights(setup, 'write');
			const before = await read(setup, setup.task, setup.admin);
			await put(setup, setup.task, amountOf(CENTS));
			await put(setup, setup.task, amountOf(CENTS + 1));

			for (const person of [setup.admin, setup.staff]) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const res = await read(setup, setup.task, person);
				const task = taskDetailSchema.parse(res.body);

				expect(Object.keys(valuesOf(task))).toStrictEqual(
					FIELD_TYPES.filter((type) => type !== 'amount').toReversed(),
				);
				expect(task.amountHistory).toStrictEqual([]);
				expect(res.text).not.toContain(setup.fields.amount);
				expect(res.text).not.toContain('Feld amount');
				expect(res.text).not.toContain(String(CENTS));
			}

			// Byte for byte as before there was one.
			const after = await read(setup, setup.task, setup.admin);

			expect(after.text).toBe(before.text);
		});

		it('answers a write without the right like one on an unknown field', async () => {
			await setRights(setup, 'write');
			await put(setup, setup.task, amountOf(CENTS));

			for (const person of [setup.admin, setup.staff]) {
				for (const value of [amountOf(1), amountOf(CENTS), amountOf(null), ...examples(setup)]) {
					const route = valueRoute(setup.task, setup.fields.amount);
					// oxlint-disable-next-line no-await-in-loop -- one after another
					const refused = await send(setup, route, value, person);
					// oxlint-disable-next-line no-await-in-loop -- one after another
					const unknown = await send(setup, valueRoute(setup.task, randomUUID()), value, person);

					expect(answerOf(refused)).toStrictEqual(NOT_FOUND);
					expect(rawAnswerOf(refused)).toStrictEqual(rawAnswerOf(unknown));
				}
			}

			expect(valuesOf(await detail(setup, setup.task))).toMatchObject({ amount: CENTS });
			await expect(amountEntries(setup)).resolves.toHaveLength(1);
		});

		it('stores no amount without its entry, and tells no log or answer of it', async () => {
			await put(setup, setup.task, amountOf(5));
			await refuseInserts(setup, 'audit_entries');
			const logs = captureLogs();

			await expect(set(setup, setup.task, amountOf(CENTS))).resolves.toStrictEqual(FAILED);
			expect(logs()).toContain('Unexpected error');
			expect(logs()).not.toContain(String(CENTS));
			expect(valuesOf(await detail(setup, setup.task))).toMatchObject({ amount: 5 });
		});

		it('stores no entry without its amount', async () => {
			await refuseInserts(setup, 'custom_field_values');
			captureLogs();

			await expect(set(setup, setup.task, amountOf(CENTS))).resolves.toStrictEqual(FAILED);
			await expect(amountEntries(setup)).resolves.toStrictEqual([]);
		});
	});

	describe('deleting a task', () => {
		it('records the amounts of the task and its sub-tasks, and does not tell of them', async () => {
			await fill(setup, setup.task);
			await put(setup, setup.subtask, amountOf(-500));
			await put(setup, setup.other, amountOf(7));
			const before = await amountEntries(setup);

			// Someone who may delete it but not see the amounts.
			expect(answerOf(await remove(setup, setup.task, setup.admin))).toStrictEqual(DONE);

			const entries = await amountEntries(setup);
			const field = setup.fields.amount;
			const entry = { actorId: setup.admin.id, projectId: setup.id, subjectType: 'task' };

			expect(entries).toHaveLength(before.length + 2);
			expect(entries.slice(before.length)).toStrictEqual(
				expect.arrayContaining([
					expect.objectContaining({
						...entry,
						data: { after: null, before: CENTS, field },
						subjectId: setup.task,
					}),
					expect.objectContaining({
						...entry,
						data: { after: null, before: -500, field },
						subjectId: setup.subtask,
					}),
				]),
			);
			// Only the amount of the other task is left.
			await expect(valueCount(setup)).resolves.toBe(1);
		});

		it('records only the amount of a sub-task that is deleted alone', async () => {
			await put(setup, setup.task, amountOf(1));
			await put(setup, setup.subtask, amountOf(2));

			expect(answerOf(await remove(setup, setup.subtask, setup.board))).toStrictEqual(DONE);

			const entries = await amountEntries(setup);

			expect(entries.slice(2)).toMatchObject([
				{ data: { after: null, before: 2 }, subjectId: setup.subtask },
			]);
		});

		it('keeps the task when an amount cannot be recorded', async () => {
			await put(setup, setup.subtask, amountOf(CENTS));
			await refuseInserts(setup, 'audit_entries');
			const logs = captureLogs();

			expect(answerOf(await remove(setup, setup.task, setup.board))).toStrictEqual(FAILED);
			expect(logs()).not.toContain(String(CENTS));
			expect(valuesOf(await detail(setup, setup.subtask))).toMatchObject({ amount: CENTS });
		});

		it('records no amount when the task cannot be deleted', async () => {
			await put(setup, setup.task, amountOf(CENTS));
			await refuseInserts(setup, 'task_events');
			captureLogs();

			expect(answerOf(await remove(setup, setup.task, setup.board))).toStrictEqual(FAILED);
			expect(valuesOf(await detail(setup, setup.task))).toMatchObject({ amount: CENTS });
			// Only the entry of setting it.
			await expect(amountEntries(setup)).resolves.toHaveLength(1);
		});
	});

	describe('duplicating a task', () => {
		it('copies text, number, choice, person and provider, not dates and amounts', async () => {
			await fill(setup, setup.task);
			await fill(setup, setup.subtask);
			const source = await detail(setup, setup.task);
			const kept = await amountEntries(setup);

			const copy = await copyOf(setup, setup.task);
			const child = await detail(setup, copy.children[0].id);

			for (const task of [copy, child]) {
				expect(valuesOf(task)).toStrictEqual({ ...valuesOf(source), amount: null, date: null });
				expect(task.history.map(({ kind }) => kind)).toStrictEqual(['created']);
				expect(task.amountHistory).toStrictEqual([]);
			}

			await expect(detail(setup, setup.task)).resolves.toStrictEqual(source);
			await expect(amountEntries(setup)).resolves.toStrictEqual(kept);
		});

		it('leaves out people and companies that can no longer be chosen', async () => {
			await setRights(setup, 'read');
			await fill(setup, setup.task);
			await put(setup, setup.task, { type: 'person', value: setup.staff.id });
			await setRights(setup, null);
			await setArchived(setup, new Date());

			expect(valuesOf(await copyOf(setup, setup.task))).toMatchObject({
				person: null,
				provider: null,
				text: 'Muster GmbH',
			});
		});

		it('does not tell the person who copies of an amount', async () => {
			await put(setup, setup.task, amountOf(CENTS));

			const res = await duplicate(setup, setup.task, setup.admin);
			const { id } = createdResponseSchema.parse(res.body);
			const copy = await read(setup, id, setup.admin);

			expect(answerOf(res)).toStrictEqual({ body: { id }, status: 201 });
			expect(copy.text).not.toContain(setup.fields.amount);
			expect(copy.text).not.toContain('"type":"amount"');
		});
	});

	it('keeps an entry of the history whose field was deleted, without its name', async () => {
		await put(setup, setup.task, { type: 'text', value: 'x' });
		await setup.db.delete(customFields).where(eq(customFields.id, setup.fields.text));

		await expect(detail(setup, setup.task)).resolves.toMatchObject({
			history: [{ actor: { id: setup.management.id }, fieldName: null, kind: 'field' }],
		});
		await expect(set(setup, setup.task, { type: 'text', value: 'zu spät' })).resolves.toStrictEqual(
			NOT_FOUND,
		);
	});
});
