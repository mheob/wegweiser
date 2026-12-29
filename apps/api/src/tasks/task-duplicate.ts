import type { Db } from '#/db/client';
import {
	type AssigneeRecord,
	type TaskPlace,
	type TaskRecord,
	createTasksRepository,
} from '#/db/tasks-repository';
import { assignablePeople } from '#/tasks/task-views';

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

/** What every copy of one duplication shares. */
interface Copying {
	readonly actorId: string;
	/** The people who may be on a copy. */
	readonly assignable: ReadonlySet<string>;
	readonly tx: Db;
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
 * @returns The copy's id.
 */
async function copyTask(
	{ actorId, assignable, tx }: Copying,
	{ place, position, source }: Copy,
): Promise<string> {
	const repository = createTasksRepository(tx);
	const { description, id, name, priority, projectId } = source;
	const taskId = await repository.create({
		...place,
		createdBy: actorId,
		description,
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
	await repository.recordEvent({ actorId, kind: 'created', projectId, taskId });
	return taskId;
}

/**
 * Copies a task with its sub-tasks: name, description, priority, responsible and involved. People
 * who may no longer be chosen are left off.
 *
 * @param duplication - The task and who copies it.
 * @param duplication.actorId - Who.
 * @param duplication.task - The task or sub-task.
 * @param duplication.tx - The transaction, with the project locked.
 * @param place - The section or parent of the copy, checked; the copy goes to its end.
 * @returns The copy's id.
 */
async function duplicateTask(
	{ actorId, task, tx }: Duplication,
	place: TaskPlace,
): Promise<string> {
	const repository = createTasksRepository(tx);
	const { id, projectId } = task;
	const copying = { actorId, assignable: await assignablePeople(tx, projectId), tx };
	const { length } = await repository.siblings(projectId, place);
	const children = await repository.siblings(projectId, { parentId: id });
	const taskId = await copyTask(copying, { place, position: length, source: task });
	for (const [position, source] of children.entries()) {
		// oxlint-disable-next-line no-await-in-loop -- one transaction has one connection
		await copyTask(copying, { place: { parentId: taskId }, position, source });
	}
	return taskId;
}

export { duplicateTask };
