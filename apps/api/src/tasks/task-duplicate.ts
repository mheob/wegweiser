import type { Db } from '#/db/client';
import { type ValueRecord, createFieldsRepository } from '#/db/fields-repository';
import { createProvidersRepository } from '#/db/providers-repository';
import {
	type AssigneeRecord,
	type TaskPlace,
	type TaskRecord,
	createTasksRepository,
} from '#/db/tasks-repository';
import { assignablePeople } from '#/tasks/task-people';

/** What duplicating needs beyond the task. */
interface Duplication {
	readonly actorId: string;
	readonly task: TaskRecord;
	readonly tx: Db;
}

/** One task to copy and where its copy goes. */
interface Copy {
	readonly source: TaskRecord;
	readonly place: TaskPlace;
	readonly position: number;
}

/** A copy as it was made. */
interface Copied {
	readonly id: string;
	readonly name: string;
}

/** What every copy of one duplication shares. */
interface Copying {
	readonly actorId: string;
	/** The people who may be on a copy. */
	readonly assignable: ReadonlySet<string>;
	readonly tx: Db;
}

/**
 * Copies the values of the fields of a task. Dates and amounts belong to the one job and stay behind,
 * as do people and providers that can no longer be chosen. Nothing records the copied values, and
 * nothing tells that an amount was left out.
 *
 * @param copying - Who may be on a copy.
 * @param copying.assignable - The people who may be chosen.
 * @param copying.tx - The transaction.
 * @param sourceId - The task.
 * @param copyId - Its copy.
 */
async function copyValues(
	{ assignable, tx }: Pick<Copying, 'assignable' | 'tx'>,
	sourceId: string,
	copyId: string,
): Promise<void> {
	const repository = createFieldsRepository(tx);
	const values = await repository.values(sourceId);
	const providerIds = values.flatMap(({ providerId }) => (providerId === null ? [] : [providerId]));
	const providers = await createProvidersRepository(tx).names(providerIds);
	const isCopied = ({ optionId, number, providerId, text, userId }: ValueRecord): boolean =>
		text !== null ||
		number !== null ||
		optionId !== null ||
		(userId !== null && assignable.has(userId)) ||
		providers.some(({ archived, id }) => id === providerId && !archived);
	await repository.addValues(
		copyId,
		values.filter((value) => isCopied(value)),
	);
}

/**
 * Creates one copy, open and without a due date, and records it.
 *
 * @param copying - Who copies, and who may be on the copy.
 * @param copying.actorId - Who.
 * @param copying.assignable - The people who may be chosen.
 * @param copying.tx - The transaction.
 * @param copy - What is copied where.
 * @param copy.source - The task.
 * @param copy.place - The section or parent.
 * @param copy.position - The place in it.
 * @returns The copy.
 */
async function copyTask(
	{ actorId, assignable, tx }: Copying,
	{ place, position, source }: Copy,
): Promise<Copied> {
	const repository = createTasksRepository(tx);
	const { description, descriptionDoc, id, name, priority, projectId } = source;
	const taskId = await repository.create({
		...place,
		createdBy: actorId,
		description,
		descriptionDoc,
		name,
		position,
		priority,
		projectId,
	});
	const assignees = await repository.assignees([id]);
	await repository.replaceAssignees(taskId, {
		roles: assignees.flatMap((entry: AssigneeRecord) => (entry.role === null ? [] : [entry.role])),
		userIds: assignees.flatMap((entry: AssigneeRecord) =>
			entry.userId !== null && assignable.has(entry.userId) ? [entry.userId] : [],
		),
	});
	const involved = await repository.participants(id);
	await repository.replaceParticipants(
		taskId,
		involved.filter((userId) => assignable.has(userId)),
	);
	await copyValues({ assignable, tx }, id, taskId);
	await repository.recordEvent({ actorId, kind: 'created', projectId, taskId });
	return { id: taskId, name };
}

/**
 * Copies a task with its sub-tasks: name, description, priority, responsible, involved and the values
 * of its fields as far as `copyValues` takes them. People who may no longer be chosen are left off.
 *
 * @param duplication - The task and who copies it.
 * @param duplication.actorId - Who.
 * @param duplication.task - The task or sub-task.
 * @param duplication.tx - The transaction, with the project locked.
 * @param place - The section or parent of the copy, checked; the copy goes to its end.
 * @returns The copies: the task's first, then those of its sub-tasks.
 */
async function duplicateTask(
	{ actorId, task, tx }: Duplication,
	place: TaskPlace,
): Promise<[Copied, ...Copied[]]> {
	const repository = createTasksRepository(tx);
	const { id, projectId } = task;
	const copying = { actorId, assignable: await assignablePeople(tx, projectId), tx };
	const { length } = await repository.siblings(projectId, place);
	const children = await repository.siblings(projectId, { parentId: id });
	const top = await copyTask(copying, { place, position: length, source: task });
	const copies: [Copied, ...Copied[]] = [top];
	for (const [position, source] of children.entries()) {
		// oxlint-disable-next-line no-await-in-loop -- one transaction has one connection
		copies.push(await copyTask(copying, { place: { parentId: top.id }, position, source }));
	}
	return copies;
}

export { duplicateTask };
