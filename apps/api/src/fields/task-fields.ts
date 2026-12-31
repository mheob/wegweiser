import type { AmountChange, FieldType, PersonRef, TaskField } from '@wegweiser/shared';

import { listAmountChanges } from '#/db/audit';
import type { Db } from '#/db/client';
import { type FieldRecord, type ValueRecord, createFieldsRepository } from '#/db/fields-repository';
import { createProvidersRepository } from '#/db/providers-repository';
import { type TaskRecord, createTasksRepository } from '#/db/tasks-repository';
import { asSeen, assignablePeople } from '#/tasks/task-people';

// The fields of a project as one task shows them.

type Task = Pick<TaskRecord, 'id' | 'projectId'>;
type ShownProvider = Extract<TaskField, { type: 'provider' }>['value'];

/** Whom and what the values of a task name, by id. */
interface Named {
	readonly people: ReadonlyMap<string, Readonly<PersonRef>>;
	readonly providers: ReadonlyMap<string, Readonly<NonNullable<ShownProvider>>>;
}

/**
 * @param db - The database.
 * @param projectId - The project.
 * @param values - The values of a task.
 * @returns Whom and what they name: people as the project sees them, providers without contact
 *   details.
 */
async function namedIn(db: Db, projectId: string, values: readonly ValueRecord[]): Promise<Named> {
	const userIds = values.flatMap(({ userId }) => (userId === null ? [] : [userId]));
	const providerIds = values.flatMap(({ providerId }) => (providerId === null ? [] : [providerId]));
	// Most tasks name nobody, so nothing is asked for them.
	const people =
		userIds.length === 0
			? new Map<string, PersonRef>()
			: asSeen(
					await createTasksRepository(db).people(userIds),
					await assignablePeople(db, projectId),
				);
	const providers =
		providerIds.length === 0 ? [] : await createProvidersRepository(db).names(providerIds);
	return { people, providers: new Map(providers.map((provider) => [provider.id, provider])) };
}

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

/** How a field of each type is shown with its value on the task. */
const SHOWN: Readonly<
	Record<FieldType, (field: FieldRecord, value: Values, named: Named) => TaskField>
> = {
	amount: ({ id, name }, { cents }) => ({ id, name, type: 'amount', value: cents }),
	choice: ({ id, name, options }, { optionId }) => ({
		id,
		name,
		options: [...options],
		type: 'choice',
		value: optionId,
	}),
	date: ({ id, name }, { date }) => ({ id, name, type: 'date', value: date }),
	number: ({ id, name }, { number }) => ({ id, name, type: 'number', value: number }),
	person: ({ id, name }, { userId }, { people }) => ({
		id,
		name,
		type: 'person',
		value: people.get(userId ?? '') ?? null,
	}),
	provider: ({ id, name }, { providerId }, { providers }) => ({
		id,
		name,
		type: 'provider',
		value: providers.get(providerId ?? '') ?? null,
	}),
	text: ({ id, name }, { text }) => ({ id, name, type: 'text', value: text }),
};

/**
 * @param db - The database.
 * @param task - A task or sub-task.
 * @param canReadAmounts - Whether the reader has `amounts.read`.
 * @returns The fields of its project in their order with the values of the task, empty ones too.
 *   Without the right, amount fields are left out as if there were none.
 */
async function taskFields(db: Db, task: Task, canReadAmounts: boolean): Promise<TaskField[]> {
	const repository = createFieldsRepository(db);
	const fields = await repository.ofProject(task.projectId);
	const visible = fields.filter(({ type }) => type !== 'amount' || canReadAmounts);
	if (visible.length === 0) return [];
	const values = await repository.values(task.id);
	const named = await namedIn(db, task.projectId, values);
	return visible.map((field) => {
		const value = values.find(({ fieldId }) => fieldId === field.id);
		return SHOWN[field.type](field, value ?? NO_VALUE, named);
	});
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

export { amountHistory, taskFields };
