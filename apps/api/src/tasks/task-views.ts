import {
	ASSIGNEE_ROLES,
	type PersonRef,
	plainTextToRichText,
	type RichText,
	type TaskDetail,
	type TaskSummary,
} from '@wegweiser/shared';

import { byName } from '#/common/by-name';
import { createAttachmentsRepository, type ListedAttachment } from '#/db/attachments-repository';
import type { Db } from '#/db/client';
import { createCommentsRepository, type ListedComment } from '#/db/comments-repository';
import { createFieldsRepository } from '#/db/fields-repository';
import {
	type CandidateRecord,
	type RoleLevels,
	createProjectsRepository,
} from '#/db/projects-repository';
import {
	type AssigneeRecord,
	type TaskEventRecord,
	type TaskRecord,
	type TasksRepository,
	createTasksRepository,
} from '#/db/tasks-repository';
import { type Access, projectLevel } from '#/projects/project-access';

// How the api shows tasks: what `GET /tasks/:id` and `GET /projects/:id` answer.

/** What showing tasks of one project needs to know about them. */
interface Shown {
	/** Every task that is shown or counted. */
	readonly all: readonly TaskRecord[];
	readonly assignees: readonly AssigneeRecord[];
	/** How many files each task has; a task without any is left out. */
	readonly attachmentCounts: ReadonlyMap<string, number>;
	/** How many comments each task has; a task without any is left out. */
	readonly commentCounts: ReadonlyMap<string, number>;
	/** The people by id; `active` says whether they may still be chosen in this project. */
	readonly people: ReadonlyMap<string, Readonly<PersonRef>>;
}

/**
 * @param candidates - Everyone who may still be chosen somewhere, with their level in one project.
 * @param roleLevels - That project's level per role.
 * @returns The ids of those who may be chosen there: with any level.
 */
function withAccess(
	candidates: readonly Readonly<CandidateRecord>[],
	roleLevels: RoleLevels,
): Set<string> {
	return new Set(
		candidates
			.filter((entry) => projectLevel(entry.roles, roleLevels, entry.personLevel) !== null)
			.map((entry) => entry.person.id),
	);
}

/**
 * @param db - The database, or a transaction.
 * @param projectId - A project.
 * @returns The ids of the people who may be chosen: with any level, neither deactivated nor
 *   anonymized.
 */
async function assignablePeople(db: Db, projectId: string): Promise<Set<string>> {
	const repository = createProjectsRepository(db);
	const roleLevels = await repository.roleLevels(projectId);
	return withAccess(await repository.candidates(projectId), roleLevels);
}

/**
 * @param found - The people on the shown tasks.
 * @param assignable - Who may be chosen in the project.
 * @returns The people by id, marked as the project sees them.
 */
function asSeen(found: readonly PersonRef[], assignable: ReadonlySet<string>): Shown['people'] {
	return new Map(
		found.map(({ id, name }: Readonly<PersonRef>) => [
			id,
			{ active: assignable.has(id), id, name },
		]),
	);
}

/**
 * @param ids - People on a task.
 * @param people - Everyone on the shown tasks.
 * @returns Those people by name.
 */
function peopleOf(ids: readonly string[], people: Shown['people']): PersonRef[] {
	const found = ids.flatMap((id) => {
		const person = people.get(id);
		return person === undefined ? [] : [person];
	});
	return byName(found, (person: Readonly<PersonRef>) => person);
}

/**
 * @param task - The task.
 * @param shown - What is known about the tasks.
 * @returns The task as lists show it: people by name, then roles.
 */
function summaryOf(task: TaskRecord, shown: Shown): TaskSummary {
	const own = shown.assignees.filter((entry: AssigneeRecord) => entry.taskId === task.id);
	const persons = peopleOf(
		own.flatMap((entry: AssigneeRecord) => (entry.userId === null ? [] : [entry.userId])),
		shown.people,
	);
	const roles = ASSIGNEE_ROLES.filter((role) =>
		own.some((entry: AssigneeRecord) => entry.role === role),
	);
	const children = shown.all.filter((child: TaskRecord) => child.parentId === task.id);
	return {
		attachmentCount: shown.attachmentCounts.get(task.id) ?? 0,
		commentCount: shown.commentCounts.get(task.id) ?? 0,
		completedAt: task.completedAt?.toISOString() ?? null,
		due: task.due,
		id: task.id,
		name: task.name,
		parentId: task.parentId,
		priority: task.priority,
		responsible: [
			...persons.map((person: Readonly<PersonRef>) => ({ kind: 'person' as const, person })),
			...roles.map((role) => ({ kind: 'role' as const, role })),
		],
		sectionId: task.sectionId,
		subtasks: {
			done: children.filter((child: TaskRecord) => child.completedAt !== null).length,
			total: children.length,
		},
	};
}

/**
 * @param db - The database, or a transaction.
 * @param projectId - The project.
 * @param all - The tasks to show or count.
 * @param others - Further people to load, marked as the project sees them.
 * @returns What showing the tasks needs.
 */
// oxlint-disable-next-line max-params -- the database, the project, its tasks and more people
async function load(
	db: Db,
	projectId: string,
	all: readonly TaskRecord[],
	others: readonly string[] = [],
): Promise<Shown> {
	const repository = createTasksRepository(db);
	const ids = all.map((task: TaskRecord) => task.id);
	const assignees = await repository.assignees(ids);
	const attachmentCounts = await createAttachmentsRepository(db).countByTask(ids);
	const commentCounts = await createCommentsRepository(db).countByTask(ids);
	const assigned = assignees.flatMap((entry: AssigneeRecord) =>
		entry.userId === null ? [] : [entry.userId],
	);
	const found = await repository.people([...new Set([...assigned, ...others])]);
	const people = asSeen(found, await assignablePeople(db, projectId));
	return { all, assignees, attachmentCounts, commentCounts, people };
}

/**
 * @param db - The database.
 * @param projectId - The project.
 * @returns Its tasks without sub-tasks, by section and position.
 */
async function listProjectTasks(db: Db, projectId: string): Promise<TaskSummary[]> {
	const all = await createTasksRepository(db).ofProject(projectId);
	const sections = await createProjectsRepository(db).sections(projectId);
	const shown = await load(db, projectId, all);
	// The tasks come by position, so filtering by section keeps their order.
	return sections.flatMap((section: Readonly<{ id: string }>) =>
		all
			.filter((task: TaskRecord) => task.sectionId === section.id)
			.map((task: TaskRecord) => summaryOf(task, shown)),
	);
}

/**
 * @param repository - The data access of tasks.
 * @param task - The task.
 * @returns Who created and completed it. Whoever did something is shown as they are, not by what
 *   they may be chosen for.
 */
async function actorsOf(
	repository: TasksRepository,
	task: TaskRecord,
): Promise<Pick<TaskDetail, 'completedBy' | 'createdBy'>> {
	const { completedBy, createdBy } = task;
	const actors = await repository.people([createdBy, completedBy].filter((id) => id !== null));
	const actor = (id: string | null): PersonRef | null =>
		actors.find((person: Readonly<PersonRef>) => person.id === id) ?? null;
	const creator = actor(createdBy);
	// The column references the person, who is never deleted.
	if (creator === null) throw new Error('A task without its creator');
	return { completedBy: actor(completedBy), createdBy: creator };
}

/**
 * @param db - The database.
 * @param taskId - The task.
 * @returns Its history, oldest first. A file or a field is named only while it exists.
 */
async function historyOf(db: Db, taskId: string): Promise<TaskDetail['history']> {
	const repository = createTasksRepository(db);
	const events = await repository.events(taskId);
	const authorIds = events.flatMap(({ data }: TaskEventRecord) =>
		data.author === undefined ? [] : [data.author],
	);
	const authors = await repository.people([...new Set(authorIds)]);
	const fileIds = events.flatMap(({ data }: TaskEventRecord) =>
		data.attachment === undefined ? [] : [data.attachment],
	);
	const files = await createAttachmentsRepository(db).names(fileIds);
	const fieldIds = events.flatMap(({ data }: TaskEventRecord) =>
		data.field === undefined ? [] : [data.field],
	);
	const fields = await createFieldsRepository(db).historyNames([...new Set(fieldIds)]);
	return events.map(({ actor, at, data, id, kind }: TaskEventRecord) => ({
		actor,
		at: at.toISOString(),
		author: authors.find((person: Readonly<PersonRef>) => person.id === data.author),
		due: data.due,
		fieldName: data.field === undefined ? undefined : (fields.get(data.field) ?? null),
		file: data.attachment === undefined ? undefined : (files.get(data.attachment) ?? null),
		id,
		kind,
		section: data.section,
	}));
}

/**
 * @param db - The database.
 * @param taskId - The task.
 * @returns Its comments, oldest first. Their authors are shown as they are, like the actors.
 */
async function commentsOf(db: Db, taskId: string): Promise<TaskDetail['comments']> {
	const comments = await createCommentsRepository(db).ofTask(taskId);
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- holds the document
	return comments.map(({ author, body, createdAt, editedAt, id }: ListedComment) => ({
		author,
		body,
		createdAt: createdAt.toISOString(),
		editedAt: editedAt?.toISOString() ?? null,
		id,
	}));
}

/**
 * @param db - The database.
 * @param taskId - The task.
 * @returns Its files, oldest first. Who uploaded them is shown as they are, like the actors.
 */
async function attachmentsOf(db: Db, taskId: string): Promise<TaskDetail['attachments']> {
	const files = await createAttachmentsRepository(db).ofTask(taskId);
	return files.map(({ createdAt, id, name, size, uploader }: ListedAttachment) => ({
		createdAt: createdAt.toISOString(),
		id,
		name,
		size,
		uploader,
	}));
}

/** What the detail of a task shows besides the task itself. */
type Viewing = Access & Pick<TaskDetail, 'attachmentsEnabled'>;

/**
 * @param db - The database.
 * @param task - The task.
 * @param viewing - What the person may do in its project, and whether files can be attached.
 * @returns The task with its sub-tasks, files, comments and history.
 */
async function taskDetail(db: Db, task: TaskRecord, viewing: Viewing): Promise<TaskDetail> {
	const repository = createTasksRepository(db);
	const { description, descriptionDoc, projectId } = task;
	const children = await repository.siblings(projectId, { parentId: task.id });
	const involved = await repository.participants(task.id);
	const shown = await load(db, projectId, [task, ...children], involved);
	return {
		...summaryOf(task, shown),
		...viewing,
		...(await actorsOf(repository, task)),
		attachments: await attachmentsOf(db, task.id),
		children: children.map((child: TaskRecord) => summaryOf(child, shown)),
		comments: await commentsOf(db, task.id),
		createdAt: task.createdAt.toISOString(),
		// The column holds only what the schema of the request accepted.
		// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see above
		description: (descriptionDoc as RichText | null) ?? plainTextToRichText(description),
		history: await historyOf(db, task.id),
		involved: peopleOf(involved, shown.people),
		projectId,
	};
}

export type { Shown };
export { asSeen, assignablePeople, listProjectTasks, summaryOf, taskDetail, withAccess };
