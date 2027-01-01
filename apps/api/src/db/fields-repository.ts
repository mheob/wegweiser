import type { FieldType, SetFieldValueRequest } from '@wegweiser/shared';
import { and, asc, count, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm';

import type { Db } from '#/db/client';
import { customFieldOptions, customFields, customFieldValues } from '#/db/schema';

interface OptionRecord {
	readonly id: string;
	readonly name: string;
}

interface FieldRecord {
	readonly id: string;
	readonly name: string;
	readonly type: FieldType;
	/** In their order; empty unless the type is `choice`. */
	readonly options: readonly OptionRecord[];
}

/** On how many tasks and sub-tasks something has a value; without any it is left out. */
interface Usage {
	readonly fields: ReadonlyMap<string, number>;
	readonly options: ReadonlyMap<string, number>;
}

/** The amount a task has in a field. */
interface TaskAmount {
	readonly fieldId: string;
	readonly taskId: string;
	readonly cents: number | null;
}

/**
 * The value of a field on a task: the column of the field's type, all others null. The `number` is in
 * the form of `decimalSchema`.
 */
type ValueRecord = Readonly<Omit<typeof customFieldValues.$inferSelect, 'taskId'>>;

/** Which column holds the values of a type. */
const VALUE_COLUMNS = {
	amount: 'cents',
	choice: 'optionId',
	date: 'date',
	number: 'number',
	person: 'userId',
	provider: 'providerId',
	text: 'text',
} as const satisfies Record<FieldType, keyof ValueRecord>;

/** The data access of the fields of projects. Every id must be a UUID. */
interface FieldsRepository {
	/**
	 * Runs `fn` in one transaction, with a repository and the database of that transaction.
	 *
	 * @returns What `fn` returns, after the commit.
	 */
	readonly transaction: <T>(fn: (repository: FieldsRepository, tx: Db) => Promise<T>) => Promise<T>;
	/** @returns The fields of the project in their order. */
	readonly ofProject: (projectId: string) => Promise<FieldRecord[]>;
	/** @returns How often the fields of the project and their options are used. */
	readonly usage: (projectId: string) => Promise<Usage>;
	/** @returns The project of the field, or `null`. */
	readonly fieldProject: (fieldId: string) => Promise<string | null>;
	/** @returns The project of the option's field, or `null`. */
	readonly optionProject: (optionId: string) => Promise<string | null>;
	/**
	 * @returns The names of those of these fields that still exist, by id, for the history of a task.
	 *   An amount field is left out: its changes are only in the audit history.
	 */
	readonly historyNames: (fieldIds: readonly string[]) => Promise<Map<string, string>>;
	/** @returns The amounts of an amount field, one per task that has one. */
	readonly amounts: (fieldId: string) => Promise<TaskAmount[]>;
	/** @returns Every amount of these tasks. */
	readonly amountsOfTasks: (taskIds: readonly string[]) => Promise<TaskAmount[]>;
	/** @returns The values the task has, unsorted; an empty field has none. */
	readonly values: (taskId: string) => Promise<ValueRecord[]>;
	/** @returns Every value of the tasks and sub-tasks of the project, unsorted. */
	readonly valuesOfProject: (
		projectId: string,
	) => Promise<(ValueRecord & { readonly taskId: string })[]>;
	/**
	 * Replaces or, with null, removes the value of a field on a task. The caller checks that the type
	 * is the field's and that the task is in the field's project: the database does not.
	 */
	readonly setValue: (
		taskId: string,
		fieldId: string,
		value: Readonly<SetFieldValueRequest>,
	) => Promise<void>;
	/** Gives values to a task that has none in these fields. */
	readonly addValues: (taskId: string, values: readonly ValueRecord[]) => Promise<void>;
	/** @returns The new field's id. */
	readonly add: (field: {
		readonly projectId: string;
		readonly name: string;
		readonly type: FieldType;
		readonly position: number;
	}) => Promise<string>;
	readonly rename: (fieldId: string, name: string) => Promise<void>;
	/** Numbers the fields from 0 in the given order. Only inside `transaction`. */
	readonly order: (fieldIds: readonly string[]) => Promise<void>;
	/** Deletes the field with its options and values. */
	readonly remove: (fieldId: string) => Promise<void>;
	/** @returns The new option's id. */
	readonly addOption: (option: {
		readonly fieldId: string;
		readonly name: string;
		readonly position: number;
	}) => Promise<string>;
	readonly renameOption: (optionId: string, name: string) => Promise<void>;
	/** Numbers the options from 0 in the given order. Only inside `transaction`. */
	readonly orderOptions: (optionIds: readonly string[]) => Promise<void>;
	/** Deletes the option with the values that chose it. */
	readonly removeOption: (optionId: string) => Promise<void>;
}

/**
 * @param db - The database, or a transaction.
 * @param projectId - The project.
 * @returns Its fields in their order.
 */
async function listFields(db: Db, projectId: string): Promise<FieldRecord[]> {
	const fields = await db
		.select({ id: customFields.id, name: customFields.name, type: customFields.type })
		.from(customFields)
		.where(eq(customFields.projectId, projectId))
		.orderBy(asc(customFields.position));
	const options = await db
		.select({
			fieldId: customFieldOptions.fieldId,
			id: customFieldOptions.id,
			name: customFieldOptions.name,
		})
		.from(customFieldOptions)
		.innerJoin(customFields, eq(customFields.id, customFieldOptions.fieldId))
		.where(eq(customFields.projectId, projectId))
		.orderBy(asc(customFieldOptions.position));
	return fields.map((field: Omit<FieldRecord, 'options'>) => ({
		id: field.id,
		name: field.name,
		options: options
			.filter(({ fieldId }) => fieldId === field.id)
			.map(({ id, name }) => ({ id, name })),
		type: field.type,
	}));
}

/**
 * @param db - The database, or a transaction.
 * @param projectId - The project.
 * @returns How often its fields and their options are used.
 */
async function countValues(db: Db, projectId: string): Promise<Usage> {
	// A task has at most one value per field, so values count tasks.
	const rows = await db
		.select({
			fieldId: customFieldValues.fieldId,
			optionId: customFieldValues.optionId,
			used: count(),
		})
		.from(customFieldValues)
		.innerJoin(customFields, eq(customFields.id, customFieldValues.fieldId))
		.where(eq(customFields.projectId, projectId))
		.groupBy(customFieldValues.fieldId, customFieldValues.optionId);
	const fields = new Map<string, number>();
	const options = new Map<string, number>();
	for (const { fieldId, optionId, used } of rows) {
		fields.set(fieldId, (fields.get(fieldId) ?? 0) + used);
		if (optionId !== null) options.set(optionId, used);
	}
	return { fields, options };
}

/** The columns of `TaskAmount`. */
const AMOUNT_COLUMNS = {
	cents: customFieldValues.cents,
	fieldId: customFieldValues.fieldId,
	taskId: customFieldValues.taskId,
};

/** The columns of `ValueRecord`. */
const VALUE_RECORD_COLUMNS = {
	cents: customFieldValues.cents,
	date: customFieldValues.date,
	fieldId: customFieldValues.fieldId,
	// The column pads: `12.5` comes back as `12.500000`.
	number: sql<string | null>`trim_scale(${customFieldValues.number})::text`,
	optionId: customFieldValues.optionId,
	providerId: customFieldValues.providerId,
	text: customFieldValues.text,
	userId: customFieldValues.userId,
};

/**
 * Creates the repository on a database, or on a transaction of the caller.
 *
 * @param db - The database.
 * @returns The repository.
 */
function createFieldsRepository(db: Db): FieldsRepository {
	return {
		async add(field) {
			const [{ id }] = await db
				.insert(customFields)
				.values(field)
				.returning({ id: customFields.id });
			return id;
		},

		async addOption(option) {
			const [{ id }] = await db
				.insert(customFieldOptions)
				.values(option)
				.returning({ id: customFieldOptions.id });
			return id;
		},

		async addValues(taskId, values) {
			// Drizzle refuses an insert without rows.
			if (values.length === 0) return;
			await db.insert(customFieldValues).values(values.map((value) => ({ ...value, taskId })));
		},

		async amounts(fieldId) {
			return db
				.select(AMOUNT_COLUMNS)
				.from(customFieldValues)
				.where(eq(customFieldValues.fieldId, fieldId));
		},

		async amountsOfTasks(taskIds) {
			return db
				.select(AMOUNT_COLUMNS)
				.from(customFieldValues)
				.where(
					and(inArray(customFieldValues.taskId, [...taskIds]), isNotNull(customFieldValues.cents)),
				);
		},

		async fieldProject(fieldId) {
			const rows = await db
				.select({ projectId: customFields.projectId })
				.from(customFields)
				.where(eq(customFields.id, fieldId));
			return rows.at(0)?.projectId ?? null;
		},

		async historyNames(fieldIds) {
			const rows = await db
				.select({ id: customFields.id, name: customFields.name })
				.from(customFields)
				.where(and(inArray(customFields.id, [...fieldIds]), ne(customFields.type, 'amount')));
			return new Map(rows.map(({ id, name }) => [id, name]));
		},

		async ofProject(projectId) {
			return listFields(db, projectId);
		},

		async optionProject(optionId) {
			const rows = await db
				.select({ projectId: customFields.projectId })
				.from(customFieldOptions)
				.innerJoin(customFields, eq(customFields.id, customFieldOptions.fieldId))
				.where(eq(customFieldOptions.id, optionId));
			return rows.at(0)?.projectId ?? null;
		},

		async order(fieldIds) {
			for (const [position, id] of fieldIds.entries()) {
				// oxlint-disable-next-line no-await-in-loop -- one transaction has one connection
				await db.update(customFields).set({ position }).where(eq(customFields.id, id));
			}
		},

		async orderOptions(optionIds) {
			for (const [position, id] of optionIds.entries()) {
				// oxlint-disable-next-line no-await-in-loop -- one transaction has one connection
				await db.update(customFieldOptions).set({ position }).where(eq(customFieldOptions.id, id));
			}
		},

		async remove(fieldId) {
			await db.delete(customFields).where(eq(customFields.id, fieldId));
		},

		async removeOption(optionId) {
			await db.delete(customFieldOptions).where(eq(customFieldOptions.id, optionId));
		},

		async rename(fieldId, name) {
			await db.update(customFields).set({ name }).where(eq(customFields.id, fieldId));
		},

		async renameOption(optionId, name) {
			await db.update(customFieldOptions).set({ name }).where(eq(customFieldOptions.id, optionId));
		},

		async setValue(taskId, fieldId, { type, value }) {
			if (value === null) {
				await db
					.delete(customFieldValues)
					.where(and(eq(customFieldValues.taskId, taskId), eq(customFieldValues.fieldId, fieldId)));
				return;
			}
			// The type of a field never changes, so the row has no other column to clear.
			const column = { [VALUE_COLUMNS[type]]: value };
			await db
				.insert(customFieldValues)
				.values({ ...column, fieldId, taskId })
				.onConflictDoUpdate({
					set: column,
					target: [customFieldValues.taskId, customFieldValues.fieldId],
				});
		},

		async transaction(fn) {
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's transaction, a class
			return db.transaction(async (tx) => fn(createFieldsRepository(tx), tx));
		},

		async usage(projectId) {
			return countValues(db, projectId);
		},

		async values(taskId) {
			return db
				.select(VALUE_RECORD_COLUMNS)
				.from(customFieldValues)
				.where(eq(customFieldValues.taskId, taskId));
		},

		async valuesOfProject(projectId) {
			return db
				.select({ ...VALUE_RECORD_COLUMNS, taskId: customFieldValues.taskId })
				.from(customFieldValues)
				.innerJoin(customFields, eq(customFields.id, customFieldValues.fieldId))
				.where(eq(customFields.projectId, projectId));
		},
	};
}

export type { FieldRecord, FieldsRepository, OptionRecord, TaskAmount, ValueRecord };
export { createFieldsRepository, VALUE_COLUMNS };
