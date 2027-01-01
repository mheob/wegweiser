import type {
	AmountChange,
	FieldType,
	ListField,
	ListValue,
	PersonRef,
	TaskField,
} from '@wegweiser/shared';

import { groupBy } from '#/common/group-by';
import { listAmountChanges } from '#/db/audit';
import type { Db } from '#/db/client';
import {
	type FieldRecord,
	type FieldsRepository,
	type ValueRecord,
	createFieldsRepository,
} from '#/db/fields-repository';
import { createProvidersRepository } from '#/db/providers-repository';
import type { TaskRecord } from '#/db/tasks-repository';

// The fields of a project with the values of its tasks, for one task and for the whole project.

type Task = Pick<TaskRecord, 'id' | 'projectId'>;
/** People by id, as the project sees them. */
type People = ReadonlyMap<string, Readonly<PersonRef>>;
type ShownProvider = Extract<ListValue, { type: 'provider' }>['value'];

/** Whom and what the values of tasks name, by id. */
interface Named {
	readonly people: People;
	readonly providers: ReadonlyMap<string, Readonly<ShownProvider>>;
}

/**
 * @param db - The database.
 * @param values - Values of tasks.
 * @returns The providers they name by id, without contact details.
 */
async function providersIn(
	db: Db,
	values: readonly ValueRecord[],
): Promise<ReadonlyMap<string, Readonly<ShownProvider>>> {
	const ids = new Set(
		values.flatMap(({ providerId }) => (providerId === null ? [] : [providerId])),
	);
	// Most tasks name none, so nothing is asked for them.
	const providers = ids.size === 0 ? [] : await createProvidersRepository(db).names([...ids]);
	return new Map(providers.map((provider) => [provider.id, provider]));
}

/** What the reader may know of a project's fields and of some values in them. */
interface Readable<V extends ValueRecord> {
	/** In the order of the project. */
	readonly fields: readonly FieldRecord[];
	readonly providers: Named['providers'];
	/** The people the values name. */
	readonly userIds: readonly string[];
	readonly values: readonly V[];
}

/**
 * Fields and values that were read. The people in them are loaded together with the others of a
 * task, so they are only named here.
 */
interface Pending<T> {
	readonly userIds: readonly string[];
	/** Shows the fields, given these people. */
	readonly show: (people: People) => T;
}

/**
 * The one place that leaves out amounts: whatever shows fields or values starts here.
 *
 * @param db - The database.
 * @param projectId - The project.
 * @param canReadAmounts - Whether the reader has `amounts.read`.
 * @param load - Reads the values to show. Not called without a field to show.
 * @returns The fields of the project, the values and what they name. Without the right, amount
 *   fields and their values are left out as if there were none.
 */
// oxlint-disable-next-line max-params -- the database, the project, the right and the values
async function readable<V extends ValueRecord>(
	db: Db,
	projectId: string,
	canReadAmounts: boolean,
	load: (repository: FieldsRepository) => Promise<V[]>,
): Promise<Readable<V>> {
	const repository = createFieldsRepository(db);
	const all = await repository.ofProject(projectId);
	const fields = all.filter(({ type }) => type !== 'amount' || canReadAmounts);
	const ids = new Set(fields.map(({ id }) => id));
	const loaded = fields.length === 0 ? [] : await load(repository);
	const values = loaded.filter(({ fieldId }) => ids.has(fieldId));
	const userIds = new Set(values.flatMap(({ userId }) => (userId === null ? [] : [userId])));
	return { fields, providers: await providersIn(db, values), userIds: [...userIds], values };
}

/** `Omit` for each type of a union on its own, so that type and value stay together. */
type OmitEach<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** A type with its value, null for none. */
type Shown = OmitEach<TaskField, 'id' | 'name' | 'options'>;
/** A type with a value. */
type Filled = OmitEach<ListValue, 'field'>;

type Values = Omit<ValueRecord, 'fieldId'>;

const NO_VALUE: Values = {
	cents: null,
	date: null,
	number: null,
	optionId: null,
	providerId: null,
	text: null,
	userId: null,
};

/** How a value of each type is shown. */
const SHOWN: Readonly<Record<FieldType, (value: Values, named: Named) => Shown>> = {
	amount: ({ cents }) => ({ type: 'amount', value: cents }),
	choice: ({ optionId }) => ({ type: 'choice', value: optionId }),
	date: ({ date }) => ({ type: 'date', value: date }),
	number: ({ number }) => ({ type: 'number', value: number }),
	person: ({ userId }, { people }) => ({ type: 'person', value: people.get(userId ?? '') ?? null }),
	provider: ({ providerId }, { providers }) => ({
		type: 'provider',
		value: providers.get(providerId ?? '') ?? null,
	}),
	text: ({ text }) => ({ type: 'text', value: text }),
};

/**
 * @param shown - A type with its value.
 * @returns Whether there is a value.
 */
function isFilled(shown: Shown): shown is Filled {
	return shown.value !== null;
}

/**
 * @param field - A field of the project.
 * @param shown - The value a task has in it.
 * @returns The field as the task shows it.
 */
function fieldWith(field: FieldRecord, shown: Shown): TaskField {
	const { id, name, options } = field;
	return shown.type === 'choice'
		? { id, name, ...shown, options: [...options] }
		: { id, name, ...shown };
}

/**
 * @param db - The database.
 * @param task - A task or sub-task.
 * @param canReadAmounts - Whether the reader has `amounts.read`.
 * @returns The fields of its project in their order with the values of the task, empty ones too.
 *   Without the right, amount fields are left out as if there were none.
 */
async function taskFields(
	db: Db,
	task: Task,
	canReadAmounts: boolean,
): Promise<Pending<TaskField[]>> {
	const { fields, providers, userIds, values } = await readable(
		db,
		task.projectId,
		canReadAmounts,
		async (repository) => repository.values(task.id),
	);
	return {
		show: (people) =>
			fields.map((field) => {
				const value = values.find(({ fieldId }) => fieldId === field.id);
				return fieldWith(field, SHOWN[field.type](value ?? NO_VALUE, { people, providers }));
			}),
		userIds,
	};
}

/** The fields of a project and what its tasks have in them. */
interface ProjectFields {
	readonly fields: ListField[];
	/** The values of each task and sub-task in the order of the fields; a task without any is left out. */
	readonly valuesByTask: ReadonlyMap<string, ListValue[]>;
}

/**
 * @param fields - The fields of a project, in its order.
 * @param values - What its tasks have in them.
 * @param named - Whom and what they name.
 * @returns The values of each task in the order of the fields.
 */
function valuesByTask(
	fields: readonly FieldRecord[],
	values: readonly (ValueRecord & { readonly taskId: string })[],
	named: Named,
): ProjectFields['valuesByTask'] {
	const byField = groupBy(values, ({ fieldId }) => fieldId);
	const byTask = new Map<string, ListValue[]>();
	// Field by field, so the values of every task come in the order of the fields.
	for (const { id, type } of fields) {
		for (const value of byField.get(id) ?? []) {
			const shown = SHOWN[type](value, named);
			if (isFilled(shown)) {
				const own = byTask.get(value.taskId) ?? [];
				own.push({ field: id, ...shown });
				byTask.set(value.taskId, own);
			}
		}
	}
	return byTask;
}

/**
 * @param db - The database.
 * @param projectId - The project.
 * @param canReadAmounts - Whether the reader has `amounts.read`.
 * @returns Its fields in their order and the values of all its tasks. Without the right, amount
 *   fields are left out as if there were none.
 */
async function projectFields(
	db: Db,
	projectId: string,
	canReadAmounts: boolean,
): Promise<Pending<ProjectFields>> {
	const { fields, providers, userIds, values } = await readable(
		db,
		projectId,
		canReadAmounts,
		async (repository) => repository.valuesOfProject(projectId),
	);
	return {
		show: (people) => ({
			fields: fields.map(({ id, name, options, type }) => ({
				id,
				name,
				options: [...options],
				type,
			})),
			valuesByTask: valuesByTask(fields, values, { people, providers }),
		}),
		userIds,
	};
}

/**
 * Only for people with `amounts.read`.
 *
 * @param db - The database.
 * @param task - A task or sub-task.
 * @returns The changes of its amounts, oldest first, with the names people and fields have now.
 */
async function amountHistory(db: Db, task: Task): Promise<AmountChange[]> {
	const changes = await listAmountChanges(db, task.id);
	if (changes.length === 0) return [];
	const fields = await createFieldsRepository(db).ofProject(task.projectId);
	return changes.map(({ actor, after, at, before, field, id }) => ({
		actor,
		after,
		at: at.toISOString(),
		before,
		field: fields.find((present) => present.id === field)?.name ?? null,
		id,
	}));
}

export { amountHistory, projectFields, taskFields };
