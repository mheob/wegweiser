import type { AccessLevel, MyTask } from '@wegweiser/shared';

import type { Principal } from '#/auth/principal';
import { createAttachmentsRepository } from '#/db/attachments-repository';
import type { Db } from '#/db/client';
import { createCommentsRepository } from '#/db/comments-repository';
import { createProjectsRepository } from '#/db/projects-repository';
import { type AssigneeRecord, type TaskRecord, createTasksRepository } from '#/db/tasks-repository';
import { visibleProjects } from '#/projects/project-access';
import { inOrder } from '#/tasks/task-order';
import { asSeen, withAccess } from '#/tasks/task-people';
import { childrenOf, type Shown, summaryOf } from '#/tasks/task-views';

/** How many done tasks "my tasks" shows at most. */
const MAX_DONE = 100;

/** Which further tasks are shown. */
interface Wanted {
	readonly done: boolean;
	readonly involved: boolean;
}

/** An active project that the person has a level in. */
interface OwnProject {
	readonly id: string;
	readonly name: string;
	readonly level: AccessLevel;
	/** What showing its tasks needs. */
	readonly shown: Shown;
}

/** The person's projects with their tasks. */
interface Visible {
	readonly projects: readonly OwnProject[];
	readonly tasks: readonly TaskRecord[];
	readonly assignees: readonly AssigneeRecord[];
}

/**
 * @param db - The database.
 * @param tasks - Tasks.
 * @returns Who is on them, how many files and comments they have, in one query each, and which
 *   belong to which.
 */
async function onTasks(db: Db, tasks: readonly TaskRecord[]): Promise<Omit<Shown, 'people'>> {
	const ids = tasks.map((task: TaskRecord) => task.id);
	return {
		assignees: await createTasksRepository(db).assignees(ids),
		attachmentCounts: await createAttachmentsRepository(db).countByTask(ids),
		// A sub-task is in the project of its task.
		children: childrenOf(tasks),
		commentCounts: await createCommentsRepository(db).countByTask(ids),
	};
}

/**
 * Everything the person may see, with what showing it needs. The number of queries does not depend
 * on the number of projects or tasks.
 *
 * @param db - The database.
 * @param principal - The signed-in person.
 * @returns The active projects with a level of the person, their tasks and who is on those.
 */
async function ownProjects(db: Db, principal: Principal): Promise<Visible> {
	const tasksRepository = createTasksRepository(db);
	const all = await visibleProjects(db, principal);
	const visible = all.filter(({ archivedAt }) => archivedAt === null);
	const ids = visible.map((project: Readonly<{ id: string }>) => project.id);
	const tasks = await tasksRepository.ofProjects(ids);
	const { assignees, attachmentCounts, children, commentCounts } = await onTasks(db, tasks);
	const found = await tasksRepository.people([
		...new Set(
			assignees.flatMap((entry: AssigneeRecord) => (entry.userId === null ? [] : [entry.userId])),
		),
	]);
	const candidates = await createProjectsRepository(db).candidatesOf(ids);
	const projects = visible.map((project: Readonly<(typeof visible)[number]>) => ({
		id: project.id,
		level: project.level,
		name: project.name,
		shown: {
			assignees,
			attachmentCounts,
			children,
			commentCounts,
			people: asSeen(found, withAccess(candidates.get(project.id) ?? [], project.roleLevels)),
		},
	}));
	return { assignees, projects, tasks };
}

/**
 * @param db - The database.
 * @param principal - The signed-in person.
 * @param assignees - Who is on the tasks of the person's projects.
 * @param involved - Whether to add the tasks they are involved in.
 * @returns The ids of the person's tasks. Those of other projects may be among them.
 */
// oxlint-disable-next-line max-params -- the database, the person, the assignees and the flag
async function taskIdsOf(
	db: Db,
	principal: Principal,
	assignees: readonly AssigneeRecord[],
	involved: boolean,
): Promise<Set<string>> {
	const roles = new Set<string>(principal.roles);
	const byResponsibility = assignees
		.filter((entry: AssigneeRecord) =>
			entry.userId === null ? roles.has(entry.role) : entry.userId === principal.userId,
		)
		.map((entry: AssigneeRecord) => entry.taskId);
	const byInvolvement = involved ? await createTasksRepository(db).involving(principal.userId) : [];
	return new Set([...byResponsibility, ...byInvolvement]);
}

/**
 * @param db - The database.
 * @param principal - The signed-in person.
 * @param wanted - Whether to add the tasks they are involved in, and the done ones.
 * @returns The tasks and sub-tasks the person is responsible for, by name or through a role, in
 *   projects they have a level in: open ones first, then the newest done ones.
 */
async function listMyTasks(db: Db, principal: Principal, wanted: Wanted): Promise<MyTask[]> {
	const { assignees, projects, tasks } = await ownProjects(db, principal);
	const own = await taskIdsOf(db, principal, assignees, wanted.involved);
	const byId = new Map(projects.map((project: OwnProject) => [project.id, project]));
	const names = new Map(tasks.map((task: TaskRecord) => [task.id, task.name]));
	// Only tasks of the person's projects are in `tasks`, so no other id of `own` is ever shown.
	const mine = tasks.filter((task: TaskRecord) => own.has(task.id));
	const { done, open } = inOrder(mine);
	const shown = wanted.done ? [...open, ...done.slice(0, MAX_DONE)] : open;
	return shown.flatMap((task: TaskRecord) => {
		const project = byId.get(task.projectId);
		if (project === undefined) return [];
		return [
			{
				...summaryOf(task, project.shown),
				level: project.level,
				parentName: task.parentId === null ? null : (names.get(task.parentId) ?? null),
				projectId: project.id,
				projectName: project.name,
			},
		];
	});
}

export { listMyTasks };
