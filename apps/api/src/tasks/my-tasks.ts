import { type AccessLevel, type MyTask, PRIORITIES } from '@wegweiser/shared';

import type { Principal } from '#/auth/principal';
import { BY_NAME } from '#/common/by-name';
import { createAttachmentsRepository } from '#/db/attachments-repository';
import type { Db } from '#/db/client';
import { createCommentsRepository } from '#/db/comments-repository';
import {
	type ProjectListRecord,
	type ProjectsRepository,
	createProjectsRepository,
} from '#/db/projects-repository';
import { type AssigneeRecord, type TaskRecord, createTasksRepository } from '#/db/tasks-repository';
import { projectLevel } from '#/projects/project-access';
import { asSeen, withAccess } from '#/tasks/task-people';
import { type Shown, summaryOf } from '#/tasks/task-views';

/** How many done tasks "my tasks" shows at most. */
const MAX_DONE = 100;

/** Which further tasks are shown. */
interface Wanted {
	readonly done: boolean;
	readonly involved: boolean;
}

/** `-1` of a comparator: the first one comes first. */
const BEFORE = -1;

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
 * @param repository - The data access of projects.
 * @param principal - The signed-in person.
 * @returns The active projects the person has a level in.
 */
async function visibleProjects(
	repository: ProjectsRepository,
	principal: Principal,
): Promise<(ProjectListRecord & { readonly level: AccessLevel })[]> {
	const all = await repository.listFor(principal.userId);
	return all.flatMap((project: Readonly<ProjectListRecord>) => {
		const level = projectLevel(principal.roles, project.roleLevels, project.personLevel);
		return level === null || project.archivedAt !== null ? [] : [{ ...project, level }];
	});
}

/**
 * @param db - The database.
 * @param tasks - Tasks.
 * @returns Who is on them and how many files and comments they have, in one query each.
 */
async function onTasks(
	db: Db,
	tasks: readonly TaskRecord[],
): Promise<Pick<Shown, 'assignees' | 'attachmentCounts' | 'commentCounts'>> {
	const ids = tasks.map((task: TaskRecord) => task.id);
	return {
		assignees: await createTasksRepository(db).assignees(ids),
		attachmentCounts: await createAttachmentsRepository(db).countByTask(ids),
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
	const projectsRepository = createProjectsRepository(db);
	const tasksRepository = createTasksRepository(db);
	const visible = await visibleProjects(projectsRepository, principal);
	const ids = visible.map((project: Readonly<{ id: string }>) => project.id);
	const tasks = await tasksRepository.ofProjects(ids);
	const { assignees, attachmentCounts, commentCounts } = await onTasks(db, tasks);
	const found = await tasksRepository.people([
		...new Set(
			assignees.flatMap((entry: AssigneeRecord) => (entry.userId === null ? [] : [entry.userId])),
		),
	]);
	const candidates = await projectsRepository.candidatesOf(ids);
	const projects = visible.map((project: Readonly<(typeof visible)[number]>) => ({
		id: project.id,
		level: project.level,
		name: project.name,
		shown: {
			all: tasks.filter((task: TaskRecord) => task.projectId === project.id),
			assignees,
			attachmentCounts,
			commentCounts,
			people: asSeen(found, withAccess(candidates.get(project.id) ?? [], project.roleLevels)),
		},
	}));
	return { assignees, projects, tasks };
}

/**
 * @param a - A task.
 * @param b - Another task.
 * @returns By due date (none last), then the higher priority, then the name.
 */
function compareOpen(a: TaskRecord, b: TaskRecord): number {
	if (a.due !== b.due) {
		if (a.due === null) return 1;
		if (b.due === null) return BEFORE;
		// ISO dates sort as text.
		return a.due < b.due ? BEFORE : 1;
	}
	// `PRIORITIES` goes from the lowest to the highest.
	return (
		PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority) ||
		BY_NAME.compare(a.name, b.name)
	);
}

/**
 * @param a - A done task.
 * @param b - Another done task.
 * @returns The one completed later first.
 */
function compareDone(a: TaskRecord, b: TaskRecord): number {
	return (b.completedAt?.getTime() ?? 0) - (a.completedAt?.getTime() ?? 0);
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
 * @param mine - The person's tasks.
 * @param withDone - Whether to add the done ones.
 * @returns Open ones first, then at most `MAX_DONE` done ones.
 */
function inOrder(mine: readonly TaskRecord[], withDone: boolean): TaskRecord[] {
	const open = mine.filter((task: TaskRecord) => task.completedAt === null).toSorted(compareOpen);
	if (!withDone) return open;
	const done = mine.filter((task: TaskRecord) => task.completedAt !== null).toSorted(compareDone);
	return [...open, ...done.slice(0, MAX_DONE)];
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
	return inOrder(mine, wanted.done).flatMap((task: TaskRecord) => {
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
