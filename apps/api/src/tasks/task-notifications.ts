import { ASSIGNEE_ROLES } from '@wegweiser/shared';

import type { Db } from '#/db/client';
import { notify } from '#/db/notifications';
import { createProjectsRepository } from '#/db/projects-repository';
import { type AssigneeRecord, type TaskRecord, createTasksRepository } from '#/db/tasks-repository';
import { withAccess } from '#/tasks/task-views';

// Who is responsible for a task, and telling them.

/**
 * @param tx - The database, or a transaction.
 * @param task - The task.
 * @returns The people who are responsible for it, in person or through a role, and who may be
 *   chosen in its project: with any level, neither deactivated nor anonymized.
 */
async function responsiblePeople(
	tx: Db,
	task: Pick<TaskRecord, 'id' | 'projectId'>,
): Promise<string[]> {
	const assignees = await createTasksRepository(tx).assignees([task.id]);
	if (assignees.length === 0) return [];
	const projects = createProjectsRepository(tx);
	const roleLevels = await projects.roleLevels(task.projectId);
	const candidates = await projects.candidates(task.projectId);
	const assignable = withAccess(candidates, roleLevels);
	const userIds = new Set(assignees.map((entry: AssigneeRecord) => entry.userId));
	const roles = ASSIGNEE_ROLES.filter((role) =>
		assignees.some((entry: AssigneeRecord) => entry.role === role),
	);
	return candidates
		.filter(
			(entry) =>
				assignable.has(entry.person.id) &&
				(userIds.has(entry.person.id) || roles.some((role) => entry.roles.includes(role))),
		)
		.map((entry) => entry.person.id);
}

/** Who is told about which task. */
interface Assignment {
	readonly actorId: string;
	readonly recipients: readonly string[];
	readonly task: { readonly id: string; readonly name: string };
	/** The time of the app's `CLOCK`. */
	readonly now: Readonly<Date>;
}

/**
 * Tells people that they are responsible for a task now.
 *
 * @param tx - The transaction of the change.
 * @param assignment - Who is told about which task; the actor hears nothing.
 * @returns The ids of the notifications, for `NotificationDispatcher.sendNow` after the commit.
 */
async function notifyAssigned(tx: Db, assignment: Assignment): Promise<string[]> {
	const { actorId, now, recipients, task } = assignment;
	return notify(tx, {
		actorId,
		data: { name: task.name, taskId: task.id },
		kind: 'task.assigned',
		now,
		recipients,
		subject: { id: task.id, type: 'task' },
	});
}

/**
 * Tells the people who are responsible for the copies of a duplication.
 *
 * @param duplication - Who duplicated what.
 * @param duplication.actorId - Who; they hear nothing.
 * @param duplication.task - The duplicated task, whose project the copies are in.
 * @param duplication.tx - The transaction.
 * @param copies - The copies.
 * @param now - The time of the app's `CLOCK`.
 * @returns The ids of the notifications.
 */
// oxlint-disable-next-line max-params -- who, what was made and when
async function notifyCopies(
	{
		actorId,
		task,
		tx,
	}: {
		readonly actorId: string;
		readonly task: Readonly<{ projectId: string }>;
		readonly tx: Db;
	},
	copies: readonly Assignment['task'][],
	now: Readonly<Date>,
): Promise<string[]> {
	const ids: string[] = [];
	for (const copy of copies) {
		// oxlint-disable-next-line no-await-in-loop -- one transaction has one connection
		const recipients = await responsiblePeople(tx, { id: copy.id, projectId: task.projectId });
		// oxlint-disable-next-line no-await-in-loop -- see above
		ids.push(...(await notifyAssigned(tx, { actorId, now, recipients, task: copy })));
	}
	return ids;
}

export { notifyAssigned, notifyCopies, responsiblePeople };
