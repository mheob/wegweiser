import {
	API_PATHS,
	FIELD_TYPES,
	type FieldType,
	type ListValue,
	type ProjectDetail,
	projectDetailSchema,
} from '@wegweiser/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import {
	customFieldOptions,
	customFields,
	customFieldValues,
	sections,
	serviceProviders,
	tasks,
	users,
} from '#/db/schema';
import { countQueries } from '#test/count-queries';
import { createProject } from '#test/projects';
import { createTestApp, type TestApp } from '#test/test-app';
import { type SignedIn, signedIn, write } from '#test/users';

// Digits that no id, date or count of an answer holds by chance.
const CENTS = 987_654_321;
const PHONE = '+49 800 5550100';
const EMAIL = 'dachbau@example.org';
const DONE_AT = '2027-01-05T10:00:00.000Z';
const MANY = 20;

/** The types in the order of the project, which is not the one they were created in. */
const IN_ORDER = FIELD_TYPES.toReversed();

interface Setup {
	readonly app: TestApp;
	readonly db: Db;
	/** Level `manage`, without `amounts.read`. */
	readonly admin: SignedIn;
	/** With `amounts.read`. */
	readonly board: SignedIn;
	/** No access until an exception gives it, and never `amounts.read`. */
	readonly staff: SignedIn;
	readonly id: string;
	readonly section: string;
	readonly fields: Readonly<Record<FieldType, string>>;
	/** The options of the choice field in their order, which is not the one of their names. */
	readonly options: readonly { readonly id: string; readonly name: string }[];
	readonly provider: string;
}

/** What differs from an open task at the end of the section. */
interface TaskOptions {
	readonly done?: boolean;
	readonly parentId?: string;
	readonly position?: number;
}

/**
 * @param setup - The app.
 * @param name - The name of the new task.
 * @param options - What differs.
 * @returns Its id.
 */
async function addTask(setup: Setup, name: string, options: TaskOptions = {}): Promise<string> {
	const { done = false, parentId = null, position = 0 } = options;
	const [{ id }] = await setup.db
		.insert(tasks)
		.values({
			completedAt: done ? new Date(DONE_AT) : null,
			completedBy: done ? setup.admin.id : null,
			createdBy: setup.admin.id,
			name,
			parentId,
			position,
			projectId: setup.id,
			sectionId: parentId === null ? setup.section : null,
		})
		.returning({ id: tasks.id });
	return id;
}

/**
 * Gives a task an example value in the fields of these types.
 *
 * @param setup - The app.
 * @param taskId - The task.
 * @param types - The types.
 */
async function fill(
	setup: Setup,
	taskId: string,
	types: readonly FieldType[] = FIELD_TYPES,
): Promise<void> {
	const columns = {
		amount: { cents: CENTS },
		choice: { optionId: setup.options[0].id },
		date: { date: '2027-03-01' },
		number: { number: '12.5' },
		person: { userId: setup.staff.id },
		provider: { providerId: setup.provider },
		text: { text: 'Muster GmbH' },
	} as const satisfies Record<FieldType, object>;
	for (const type of types) {
		// oxlint-disable-next-line no-await-in-loop -- one after another
		await setup.db
			.insert(customFieldValues)
			.values({ ...columns[type], fieldId: setup.fields[type], taskId });
	}
}

/**
 * @param setup - The app.
 * @returns What `fill` stores, as a project shows it while the person has access.
 */
function filled(setup: Setup): ListValue[] {
	const { fields, options, provider, staff } = setup;
	return [
		{
			field: fields.provider,
			type: 'provider',
			value: { archived: false, company: 'Muster Dachbau', id: provider },
		},
		{
			field: fields.person,
			type: 'person',
			value: { active: true, id: staff.id, name: 'Paula Probe' },
		},
		{ field: fields.choice, type: 'choice', value: options[0].id },
		{ field: fields.date, type: 'date', value: '2027-03-01' },
		{ field: fields.amount, type: 'amount', value: CENTS },
		{ field: fields.number, type: 'number', value: '12.5' },
		{ field: fields.text, type: 'text', value: 'Muster GmbH' },
	];
}

/**
 * @param setup - The app.
 * @param person - Who reads.
 * @returns The answer.
 */
async function read(setup: Setup, person: SignedIn = setup.board): Promise<request.Response> {
	return request(setup.app.getHttpServer())
		.get(`${API_PATHS.projects}/${setup.id}`)
		.set('Cookie', person.cookie);
}

/**
 * @param args - What `read` takes.
 * @returns The project, which holds nothing the schema would drop.
 */
async function detail(...args: Readonly<Parameters<typeof read>>): Promise<ProjectDetail> {
	const res = await read(...args);
	const project = projectDetailSchema.parse(res.body);

	expect(res.body).toStrictEqual(project);

	return project;
}

/**
 * @param setup - The app.
 * @param level - The exception of the Hauspersonal, or none.
 */
async function setStaff(setup: Setup, level: 'read' | null): Promise<void> {
	const res = await write(setup.app, setup.admin.cookie, [
		'put',
		`${API_PATHS.projects}/${setup.id}/rights`,
	]).send({
		people: level === null ? [] : [{ id: setup.staff.id, level }],
		roles: { board: 'delete' },
	});

	expect(res.status).toBe(204);
}

/**
 * @param app - The app.
 * @returns A project without tasks, with a field per type and a provider.
 */
async function prepare(app: TestApp): Promise<Setup> {
	const db = app.get<Db>(DB);
	const admin = await signedIn(app);
	const board = await signedIn(app, { name: 'Erika Beispiel', roles: ['board'] });
	const staff = await signedIn(app, { name: 'Paula Probe', roles: ['house_staff'] });
	const id = await createProject(app, admin.cookie, 'Dachsanierung');
	const [section] = await db.select().from(sections).where(eq(sections.projectId, id));
	const stored = await db
		.insert(customFields)
		.values(
			FIELD_TYPES.map((type) => ({
				name: `Feld ${type}`,
				position: IN_ORDER.indexOf(type),
				projectId: id,
				type,
			})),
		)
		.returning({ id: customFields.id, type: customFields.type });
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- one field per type
	const fields = Object.fromEntries(stored.map((row) => [row.type, row.id])) as Setup['fields'];
	const [good, bad] = await db
		.insert(customFieldOptions)
		.values([
			{ fieldId: fields.choice, name: 'Gut', position: 1 },
			{ fieldId: fields.choice, name: 'Schlecht', position: 0 },
		])
		.returning({ id: customFieldOptions.id, name: customFieldOptions.name });
	const [provider] = await db
		.insert(serviceProviders)
		.values({ company: 'Muster Dachbau', createdBy: board.id, email: EMAIL, phone: PHONE })
		.returning({ id: serviceProviders.id });
	return {
		admin,
		app,
		board,
		db,
		fields,
		id,
		options: [bad, good],
		provider: provider.id,
		section: section.id,
		staff,
	};
}

describe('the fields and values in a project', () => {
	let app: TestApp | undefined;
	let setup: Setup;

	beforeEach(async () => {
		app = await createTestApp();
		setup = await prepare(app);
		await setStaff(setup, 'read');
	});

	afterEach(async () => {
		vi.restoreAllMocks();
		await app?.close();
		app = undefined;
	});

	it('lists the fields and their options in their order, also without tasks', async () => {
		const none = Object.fromEntries(FIELD_TYPES.map((type) => [type, []]));
		const options: Readonly<Record<string, unknown>> = { ...none, choice: setup.options };

		const { fields, tasks: listed } = await detail(setup);

		expect(listed).toStrictEqual([]);
		expect(fields).toStrictEqual(
			IN_ORDER.map((type) => ({
				id: setup.fields[type],
				name: `Feld ${type}`,
				options: options[type],
				type,
			})),
		);
	});

	it('shows the values of every type on a task and a sub-task', async () => {
		const task = await addTask(setup, 'Rinne');
		const subtask = await addTask(setup, 'Gerüst', { parentId: task });
		await addTask(setup, 'Ziegel', { position: 1 });
		await fill(setup, task);
		await fill(setup, subtask);

		const { tasks: listed } = await detail(setup);

		expect(listed).toHaveLength(2);
		expect(listed[0]).toMatchObject({ id: task, name: 'Rinne', subtasks: { done: 0, total: 1 } });
		expect(listed[0].values).toStrictEqual(filled(setup));
		expect(listed[0].subtaskValues).toStrictEqual([
			{ completedAt: null, id: subtask, name: 'Gerüst', values: filled(setup) },
		]);
		expect(listed[1]).toMatchObject({ name: 'Ziegel', subtaskValues: [], values: [] });
	});

	it('names only the sub-tasks with a value, in their order, done ones too', async () => {
		const task = await addTask(setup, 'Rinne');
		const last = await addTask(setup, 'Abbau', { parentId: task, position: 2 });
		await addTask(setup, 'Leer', { parentId: task, position: 1 });
		const first = await addTask(setup, 'Gerüst', { done: true, parentId: task, position: 0 });
		await fill(setup, last, ['text']);
		await fill(setup, first, ['number']);

		const { tasks: listed } = await detail(setup);

		expect(listed[0].values).toStrictEqual([]);
		expect(listed[0].subtaskValues).toStrictEqual([
			{
				completedAt: DONE_AT,
				id: first,
				name: 'Gerüst',
				values: [{ field: setup.fields.number, type: 'number', value: '12.5' }],
			},
			{
				completedAt: null,
				id: last,
				name: 'Abbau',
				values: [{ field: setup.fields.text, type: 'text', value: 'Muster GmbH' }],
			},
		]);
	});

	it('shows nothing of another project', async () => {
		const other = await createProject(setup.app, setup.admin.cookie, 'Garten');
		const task = await addTask(setup, 'Rinne');
		await fill(setup, task);

		const { fields, tasks: listed } = await detail({ ...setup, id: other });

		expect(fields).toStrictEqual([]);
		expect(listed).toStrictEqual([]);
	});

	it.each(['admin', 'staff'] as const)('leaves out amounts for the %s', async (who) => {
		const task = await addTask(setup, 'Rinne');
		await fill(setup, task);
		const subtask = await addTask(setup, 'Gerüst', { parentId: task });
		// This one has nothing else, so it must not appear at all.
		await fill(setup, subtask, ['amount']);

		const { fields, tasks: listed } = await detail(setup, setup[who]);

		expect(fields).toMatchObject(
			IN_ORDER.filter((type) => type !== 'amount').map((type) => ({ type })),
		);
		expect(listed[0].values).toStrictEqual(filled(setup).filter(({ type }) => type !== 'amount'));
		expect(listed[0].subtaskValues).toStrictEqual([]);
	});

	it.each([
		['admin', 'task'],
		['admin', 'sub-task'],
		['staff', 'task'],
		['staff', 'sub-task'],
	] as const)('leaves the %s no trace of the amount of a %s', async (who, where) => {
		const task = await addTask(setup, 'Rinne');
		const subtask = await addTask(setup, 'Gerüst', { parentId: task });
		await fill(setup, { 'sub-task': subtask, task }[where], ['amount']);

		const res = await read(setup, setup[who]);

		expect(res.status).toBe(200);
		expect(res.text).not.toContain(setup.fields.amount);
		expect(res.text).not.toContain('Feld amount');
		expect(res.text).not.toContain(String(CENTS));

		// Byte for byte as if there were no such field.
		await setup.db.delete(customFields).where(eq(customFields.id, setup.fields.amount));
		const without = await read(setup, setup[who]);

		expect(res.text).toBe(without.text);
	});

	it('leaves no trace of an amount when it is the only field', async () => {
		await setup.db.delete(customFields).where(eq(customFields.projectId, setup.id));
		const [{ id }] = await setup.db
			.insert(customFields)
			.values({ name: 'Kosten', position: 0, projectId: setup.id, type: 'amount' })
			.returning({ id: customFields.id });
		const task = await addTask(setup, 'Rinne');
		await setup.db.insert(customFieldValues).values({ cents: CENTS, fieldId: id, taskId: task });

		await expect(detail(setup, setup.admin)).resolves.toMatchObject({
			fields: [],
			tasks: [{ subtaskValues: [], values: [] }],
		});
		await expect(detail(setup)).resolves.toMatchObject({
			fields: [{ id, name: 'Kosten' }],
			tasks: [{ values: [{ field: id, type: 'amount', value: CENTS }] }],
		});
	});

	it('shows three keys of a company and no contact details, whoever reads', async () => {
		const task = await addTask(setup, 'Rinne');
		await fill(setup, task, ['provider']);
		await setup.db.update(serviceProviders).set({ archivedAt: new Date() });

		for (const person of [setup.admin, setup.board, setup.staff]) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await read(setup, person);

			expect(res.body).toHaveProperty('tasks.0.values.0.value', {
				archived: true,
				company: 'Muster Dachbau',
				id: setup.provider,
			});
			expect(res.text).not.toContain(PHONE);
			expect(res.text).not.toContain(EMAIL);
		}
	});

	it('marks a person who lost access or was anonymized, as the task does', async () => {
		const task = await addTask(setup, 'Rinne');
		await fill(setup, task, ['person']);
		await setStaff(setup, null);
		const shown = async (): Promise<unknown> => {
			const { tasks: listed } = await detail(setup);
			const res = await request(setup.app.getHttpServer())
				.get(`${API_PATHS.tasks}/${task}`)
				.set('Cookie', setup.board.cookie);
			const [{ value }] = listed[0].values;

			expect(res.body).toHaveProperty(`fields.${String(IN_ORDER.indexOf('person'))}.value`, value);

			return value;
		};

		await expect(shown()).resolves.toStrictEqual({
			active: false,
			id: setup.staff.id,
			name: 'Paula Probe',
		});

		const at = new Date();
		await setup.db
			.update(users)
			.set({ anonymizedAt: at, deactivatedAt: at })
			.where(eq(users.id, setup.staff.id));

		await expect(shown()).resolves.toStrictEqual({
			active: false,
			id: setup.staff.id,
			name: null,
		});
	});

	it('asks the database no more often for more tasks, sub-tasks and fields', async () => {
		const add = async (position: number): Promise<void> => {
			const task = await addTask(setup, `Aufgabe ${String(position)}`, { position });
			await fill(setup, task);
			await fill(setup, await addTask(setup, 'Teil', { parentId: task }));
		};
		const count = async (): Promise<number> => countQueries(setup.app, async () => detail(setup));
		await add(0);
		const one = await count();
		for (let position = 1; position < MANY; position += 1) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			await add(position);
		}
		await setup.db.insert(customFields).values(
			FIELD_TYPES.map((type, index) => ({
				name: `Noch ein Feld ${type}`,
				position: FIELD_TYPES.length + index,
				projectId: setup.id,
				type,
			})),
		);

		const { tasks: listed } = await detail(setup);

		expect(listed).toHaveLength(MANY);
		await expect(count()).resolves.toBe(one);
		expect(one).toBeGreaterThan(0);
	});
});
