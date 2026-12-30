import { ASSIGNEE_ROLES } from '@wegweiser/shared';

import type { Db } from '#/db/client';
import { createCommentsRepository } from '#/db/comments-repository';
import { notify } from '#/db/notifications';
import { type CandidateRecord, createProjectsRepository } from '#/db/projects-repository';
import { type AssigneeRecord, type TaskRecord, createTasksRepository } from '#/db/tasks-repository';
import { assignablePeople, withAccess } from '#/tasks/task-views';

// Who is responsible for a task, and telling them.

/** A task as far as who is responsible for it goes. */
type Held = Pick<TaskRecord, 'id' | 'projectId'>;

/**
 * @param tx - The database, or a transaction.
 * @param projectIds - Projects, without repeats.
 * @returns Per project, the people who may be chosen there, with their roles.
 */
async function assignableIn(
	tx: Db,
	projectIds: readonly string[],
): Promise<Map<string, readonly CandidateRecord[]>> {
	const projects = createProjectsRepository(tx);
	const candidates = await projects.candidatesOf(projectIds);
	const found = new Map<string, readonly CandidateRecord[]>();
	for (const projectId of projectIds) {
		// oxlint-disable-next-line no-await-in-loop -- one transaction has one connection
		const roleLevels = await projects.roleLevels(projectId);
		const own = candidates.get(projectId) ?? [];
		const assignable = withAccess(own, roleLevels);
		found.set(
			projectId,
			own.filter((entry: Readonly<CandidateRecord>) => assignable.has(entry.person.id)),
		);
	}
	return found;
}

/**
 * @param assignees - The people and roles on one task.
 * @param candidates - Who may be chosen in its project.
 * @returns Those of them who are on the task, in person or through a role.
 */
function holders(
	assignees: readonly AssigneeRecord[],
	candidates: readonly CandidateRecord[],
): string[] {
	const userIds = new Set(assignees.map((entry: AssigneeRecord) => entry.userId));
	const roles = ASSIGNEE_ROLES.filter((role) =>
		assignees.some((entry: AssigneeRecord) => entry.role === role),
	);
	return candidates
		.filter(
			(entry: Readonly<CandidateRecord>) =>
				userIds.has(entry.person.id) || roles.some((role) => entry.roles.includes(role)),
		)
		.map((entry: Readonly<CandidateRecord>) => entry.person.id);
}

/**
 * Who is responsible for several tasks, with a number of queries that grows with their projects,
 * not with the tasks.
 *
 * @param tx - The database, or a transaction.
 * @param tasks - The tasks.
 * @returns Per task id, the people who are responsible for it, in person or through a role, and
 *   who may be chosen in its project: with any level, neither deactivated nor anonymized.
 */
async function responsibleFor(tx: Db, tasks: readonly Held[]): Promise<Map<string, string[]>> {
	if (tasks.length === 0) return new Map();
	const ids = tasks.map(({ id }: Held) => id);
	const assignees = await createTasksRepository(tx).assignees(ids);
	const projectIds = [...new Set(tasks.map(({ projectId }: Held) => projectId))];
	const candidates = await assignableIn(tx, projectIds);
	return new Map(
		tasks.map(({ id, projectId }: Held) => {
			const own = assignees.filter((entry: AssigneeRecord) => entry.taskId === id);
			return [id, holders(own, candidates.get(projectId) ?? [])];
		}),
	);
}

/**
 * @param tx - The database, or a transaction.
 * @param task - The task.
 * @returns The people who are responsible for it, as `responsibleFor` finds them.
 */
async function responsiblePeople(tx: Db, task: Held): Promise<string[]> {
	const found = await responsibleFor(tx, [task]);
	return found.get(task.id) ?? [];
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

/** Who commented on which task. */
interface Commenting {
	readonly actorId: string;
	readonly task: Readonly<Pick<TaskRecord, 'id' | 'name' | 'projectId'>>;
	/** The time of the app's `CLOCK`. */
	readonly now: Readonly<Date>;
}

/**
 * Tells the people a task concerns that it has a new comment: those responsible, those involved and
 * those who have a comment on it, as far as they have access to the project.
 *
 * @param tx - The transaction of the comment.
 * @param commenting - Who commented on which task; they hear nothing.
 * @returns The ids of the notifications, for `NotificationDispatcher.sendNow` after the commit.
 */
async function notifyCommented(tx: Db, commenting: Commenting): Promise<string[]> {
	const { actorId, now, task } = commenting;
	const responsible = await responsiblePeople(tx, task);
	const involved = await createTasksRepository(tx).participants(task.id);
	const commenters = await createCommentsRepository(tx).authorsOf(task.id);
	const assignable = await assignablePeople(tx, task.projectId);
	return notify(tx, {
		actorId,
		data: { name: task.name, taskId: task.id },
		kind: 'task.commented',
		now,
		recipients: [...responsible, ...involved, ...commenters].filter((id) => assignable.has(id)),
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
	const found = await responsibleFor(
		tx,
		copies.map(({ id }) => ({ id, projectId: task.projectId })),
	);
	const ids: string[] = [];
	for (const copy of copies) {
		const recipients = found.get(copy.id) ?? [];
		// oxlint-disable-next-line no-await-in-loop -- one transaction has one connection
		ids.push(...(await notifyAssigned(tx, { actorId, now, recipients, task: copy })));
	}
	return ids;
}

export {
	assignableIn,
	notifyAssigned,
	notifyCommented,
	notifyCopies,
	responsibleFor,
	responsiblePeople,
};
