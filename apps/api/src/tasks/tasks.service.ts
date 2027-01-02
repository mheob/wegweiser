import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
	type AccessLevel,
	ASSIGNEE_ROLES,
	type AssigneeRole,
	type CreateTaskRequest,
	type DuplicateTaskRequest,
	hasAppPermission,
	hasText,
	type MoveTaskRequest,
	type RichText,
	type TaskDetail,
	type UpdateTaskRequest,
} from '@wegweiser/shared';

import type { Principal } from '#/auth/principal';
import { ApiCodeException } from '#/common/api-error';
import { CLOCK, type Clock } from '#/common/clock';
import { createAttachmentsRepository } from '#/db/attachments-repository';
import { DB, type Db } from '#/db/client';
import { createProjectsRepository } from '#/db/projects-repository';
import {
	type AssigneeRecord,
	type TaskRecord,
	type TasksRepository,
	createTasksRepository,
} from '#/db/tasks-repository';
import { recordAmountsRemoved } from '#/fields/amount-changes';
import { NotificationDispatcher } from '#/notifications/notification-dispatcher';
import { ProjectAccess } from '#/projects/project-access';
import { removeFiles } from '#/storage/attachment-files';
import { FILE_STORAGE, type FileStorage } from '#/storage/file-storage';
import { duplicateTask } from '#/tasks/task-duplicate';
import { notifyAssigned, notifyCopies, responsiblePeople } from '#/tasks/task-notifications';
import { assignablePeople } from '#/tasks/task-people';
import { taskDetail } from '#/tasks/task-views';

/** The changes of a task as their schema parses them, to read only. */
interface TaskUpdate extends Readonly<Omit<UpdateTaskRequest, 'involved' | 'responsible'>> {
	readonly involved?: readonly string[];
	readonly responsible?: readonly Readonly<NonNullable<UpdateTaskRequest['responsible']>[number]>[];
}

/** A person or role as a change names them. */
type Entry = NonNullable<TaskUpdate['responsible']>[number];

/** A change of one task, in its transaction. */
type Change<T> = (task: TaskRecord, repository: TasksRepository, tx: Db) => Promise<T>;

/**
 * @returns The answer for what does not exist, and for what the person must not learn of.
 */
function notFound(): ApiCodeException {
	return new ApiCodeException(HttpStatus.NOT_FOUND, 'not_found');
}

/**
 * @param a - Ids or roles, without repeats.
 * @param b - Others, without repeats.
 * @returns Whether they are the same, in any order.
 */
function sameSet(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((value) => b.includes(value));
}

/**
 * Newly chosen people need access; those already there stay, whatever became of them.
 *
 * @param tx - The transaction of the change.
 * @param projectId - The task's project.
 * @param chosen - The new list.
 * @param present - Who is on the list already.
 * @throws {ApiCodeException} 409 `not_assignable`.
 */
// oxlint-disable-next-line max-params -- where, and the list before and after
async function requireAssignable(
	tx: Db,
	projectId: string,
	chosen: readonly string[],
	present: readonly string[],
): Promise<void> {
	const added = chosen.filter((id) => !present.includes(id));
	if (added.length === 0) return;
	const assignable = await assignablePeople(tx, projectId);
	if (added.some((id) => !assignable.has(id))) {
		throw new ApiCodeException(HttpStatus.CONFLICT, 'not_assignable');
	}
}

/** What a change of the people of a task needs. */
interface PeopleChange {
	readonly actorId: string;
	readonly task: TaskRecord;
	readonly tx: Db;
}

/**
 * @param repository - The repository of the change's transaction.
 * @param taskId - A task.
 * @returns The people and roles that are responsible for it.
 */
async function assigneesOf(
	repository: TasksRepository,
	taskId: string,
): Promise<{ userIds: string[]; roles: AssigneeRole[] }> {
	const present = await repository.assignees([taskId]);
	return {
		roles: present.flatMap((entry: AssigneeRecord) => (entry.role === null ? [] : [entry.role])),
		userIds: present.flatMap((entry: AssigneeRecord) =>
			entry.userId === null ? [] : [entry.userId],
		),
	};
}

/**
 * @param responsible - The people and roles as a change names them.
 * @returns The people's ids, and the roles in their order without repeats.
 */
function namedIn(responsible: NonNullable<TaskUpdate['responsible']>): {
	userIds: string[];
	roles: AssigneeRole[];
} {
	return {
		roles: ASSIGNEE_ROLES.filter((role) =>
			responsible.some((entry: Entry) => entry.kind === 'role' && entry.role === role),
		),
		userIds: responsible.flatMap((entry: Entry) => (entry.kind === 'person' ? [entry.id] : [])),
	};
}

/**
 * Replaces who is responsible, if that changes anything, and records it.
 *
 * @param change - The task and who changes it.
 * @param change.actorId - Who.
 * @param change.task - The task.
 * @param change.tx - The transaction.
 * @param responsible - The new list.
 * @returns The people who are responsible now and were not before, in person or through a role.
 */
async function setResponsible(
	{ actorId, task, tx }: PeopleChange,
	responsible: NonNullable<TaskUpdate['responsible']>,
): Promise<string[]> {
	const repository = createTasksRepository(tx);
	const { roles, userIds } = namedIn(responsible);
	const present = await assigneesOf(repository, task.id);
	if (sameSet(userIds, present.userIds) && sameSet(roles, present.roles)) return [];
	await requireAssignable(tx, task.projectId, userIds, present.userIds);
	const before = new Set(await responsiblePeople(tx, task));
	await repository.replaceAssignees(task.id, { roles, userIds });
	await repository.recordEvent({
		actorId,
		kind: 'responsible',
		projectId: task.projectId,
		taskId: task.id,
	});
	const after = await responsiblePeople(tx, task);
	return after.filter((id) => !before.has(id));
}

/**
 * Replaces who is involved, if that changes anything.
 *
 * @param change - The task.
 * @param change.task - The task.
 * @param change.tx - The transaction.
 * @param involved - The new list.
 */
async function setInvolved({ task, tx }: PeopleChange, involved: readonly string[]): Promise<void> {
	const repository = createTasksRepository(tx);
	const present = await repository.participants(task.id);
	if (sameSet(involved, present)) return;
	await requireAssignable(tx, task.projectId, involved, present);
	await repository.replaceParticipants(task.id, involved);
}

/**
 * Records a changed due date.
 *
 * @param change - The task as it was and who changes it.
 * @param change.actorId - Who.
 * @param change.task - The task.
 * @param change.tx - The transaction.
 * @param due - The new date.
 */
async function recordDue({ actorId, task, tx }: PeopleChange, due: string | null): Promise<void> {
	if (due === task.due) return;
	await createTasksRepository(tx).recordEvent({
		actorId,
		data: { due },
		kind: 'due',
		projectId: task.projectId,
		taskId: task.id,
	});
}

/**
 * @param description - The new formatted text; null removes it, `undefined` changes nothing.
 * @returns The columns it sets. The old plain text goes with the first write, and a document without
 *   text is no description.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the document types are mutable arrays
function descriptionColumns(description: Readonly<RichText> | null | undefined): {
	readonly description?: string;
	readonly descriptionDoc?: Readonly<RichText> | null;
} {
	if (description === undefined) return {};
	const written = description !== null && hasText(description) ? description : null;
	return { description: '', descriptionDoc: written };
}

/** Where a new task goes and what it is called. */
interface Placed {
	readonly projectId: string;
	readonly request: Readonly<CreateTaskRequest>;
}

/**
 * @param tx - The transaction of the change.
 * @param placed - What is created.
 * @param placed.projectId - The project.
 * @param placed.request - The request.
 * @returns The place, checked: the database would take a section or parent of another project,
 *   and a sub-task under a sub-task.
 * @throws {ApiCodeException} 404 `not_found` for a section or parent that is not in the project,
 *   400 `invalid_request` for a sub-task as parent.
 */
async function placeOf(
	tx: Db,
	{ projectId, request }: Placed,
): Promise<{ sectionId: string } | { parentId: string }> {
	if ('sectionId' in request) {
		const sections = await createProjectsRepository(tx).sections(projectId);
		if (!sections.some(({ id }: Readonly<{ id: string }>) => id === request.sectionId))
			throw notFound();
		return { sectionId: request.sectionId };
	}
	const parent = await createTasksRepository(tx).findById(request.parentId);
	if (parent === null || parent.projectId !== projectId) throw notFound();
	if (parent.parentId !== null) {
		throw new ApiCodeException(HttpStatus.BAD_REQUEST, 'invalid_request');
	}
	return { parentId: request.parentId };
}

/**
 * @param task - The task to duplicate.
 * @param sectionId - The chosen section.
 * @returns Where the copy goes: a task's into the section, a sub-task's under its parent.
 * @throws {ApiCodeException} 400 `invalid_request` for a task without a section and a sub-task
 *   with one.
 */
function copyPlace(
	task: TaskRecord,
	sectionId: string | undefined,
): { sectionId: string } | { parentId: string } {
	if (task.parentId === null && sectionId !== undefined) return { sectionId };
	if (task.parentId !== null && sectionId === undefined) return { parentId: task.parentId };
	throw new ApiCodeException(HttpStatus.BAD_REQUEST, 'invalid_request');
}

/**
 * @param repository - The repository of the change's transaction.
 * @param task - A task or sub-task.
 * @returns The ids of the other tasks in its section or under its parent, in order.
 */
async function others(repository: TasksRepository, task: TaskRecord): Promise<string[]> {
	const { id, parentId, projectId, sectionId } = task;
	// The table's check: a task without a section has a parent.
	const place = sectionId === null ? { parentId: parentId ?? '' } : { sectionId };
	const siblings = await repository.siblings(projectId, place);
	return siblings.map((sibling: TaskRecord) => sibling.id).filter((sibling) => sibling !== id);
}

/**
 * @param repository - The repository of the change's transaction.
 * @param task - A task or sub-task.
 * @returns Its id and those of its sub-tasks: what goes when it is deleted.
 */
async function withSubtasks(repository: TasksRepository, task: TaskRecord): Promise<string[]> {
	const { id, projectId } = task;
	const children = await repository.siblings(projectId, { parentId: id });
	return [id, ...children.map((child: TaskRecord) => child.id)];
}

/**
 * @param tx - The transaction of the change.
 * @param projectId - The project.
 * @param sectionId - The section.
 * @returns Its name.
 * @throws {ApiCodeException} 404 `not_found` for a section that is not in the project.
 */
async function sectionName(tx: Db, projectId: string, sectionId: string): Promise<string> {
	const sections = await createProjectsRepository(tx).sections(projectId);
	const section = sections.find(({ id }: Readonly<{ id: string }>) => id === sectionId);
	if (section === undefined) throw notFound();
	return section.name;
}

/**
 * Moves a task to another section of its project and records it.
 *
 * @param change - The task and who moves it.
 * @param change.actorId - Who.
 * @param change.task - The task.
 * @param change.tx - The transaction.
 * @param move - The other section and the place in it.
 * @param move.sectionId - The section.
 * @param move.index - The place.
 * @throws {ApiCodeException} 404 `not_found` for a section that is not in the project.
 */
async function moveToSection(
	{ actorId, task, tx }: PeopleChange,
	{ index, sectionId }: { readonly sectionId: string; readonly index: number },
): Promise<void> {
	const repository = createTasksRepository(tx);
	const { id: taskId, projectId } = task;
	const name = await sectionName(tx, projectId, sectionId);
	const target = await repository.siblings(projectId, { sectionId });
	const ids = target.map((sibling: TaskRecord) => sibling.id).toSpliced(index, 0, taskId);
	const left = await others(repository, task);
	await repository.place(taskId, { position: ids.indexOf(taskId), sectionId });
	await repository.order(ids);
	await repository.order(left);
	await repository.recordEvent({
		actorId,
		data: { section: name },
		kind: 'section',
		projectId,
		taskId,
	});
}

/**
 * Tasks and sub-tasks. Every change runs in one transaction that locks the project row first and
 * checks the rights inside, as changes of projects and sections do, so that positions stay without
 * gaps and two changes at once cannot act on the same earlier state.
 */
@Injectable()
export class TasksService {
	private readonly logger = new Logger(TasksService.name);
	private readonly tasks: TasksRepository;

	// oxlint-disable-next-line max-params -- Nest injects them, nobody calls it
	public constructor(
		@Inject(DB) private readonly db: Db,
		@Inject(CLOCK) private readonly clock: Clock,
		@Inject(ProjectAccess) private readonly access: ProjectAccess,
		@Inject(NotificationDispatcher) private readonly dispatcher: NotificationDispatcher,
		@Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
	) {
		this.tasks = createTasksRepository(db);
	}

	/**
	 * @param principal - Someone with `read`.
	 * @param taskId - The task.
	 * @returns The task with its sub-tasks, fields and history; amounts only with `amounts.read`.
	 */
	public async detail(principal: Principal, taskId: string): Promise<TaskDetail> {
		const task = await this.tasks.findById(taskId);
		if (task === null) throw notFound();
		const access = await this.access.require(principal, task.projectId, 'read');
		return taskDetail(this.db, task, {
			access,
			attachmentsEnabled: this.storage !== null,
			canReadAmounts: hasAppPermission(principal.roles, 'amounts.read'),
		});
	}

	/**
	 * @param principal - Someone with `write`.
	 * @param projectId - The project.
	 * @param request - The name, and the section or the parent; the new task goes last there.
	 * @returns The new task's id.
	 */
	public async create(
		principal: Principal,
		projectId: string,
		request: Readonly<CreateTaskRequest>,
	): Promise<string> {
		return this.tasks.transaction(async (repository, tx) => {
			await createProjectsRepository(tx).lock(projectId);
			await this.access.require(principal, projectId, 'write', { tx, write: true });
			const place = await placeOf(tx, { projectId, request });
			const { length } = await repository.siblings(projectId, place);
			const taskId = await repository.create({
				...place,
				createdBy: principal.userId,
				name: request.name,
				position: length,
				projectId,
			});
			await repository.recordEvent({
				actorId: principal.userId,
				kind: 'created',
				projectId,
				taskId,
			});
			return taskId;
		});
	}

	/**
	 * Changes the fields sent. A changed due date and changed responsible are recorded; people who
	 * become responsible hear about it.
	 *
	 * @param principal - Someone with `write`.
	 * @param taskId - The task.
	 * @param changes - The fields.
	 * @throws {ApiCodeException} 409 `not_assignable` for a newly chosen person without access.
	 */
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the document types are mutable arrays
	public async update(principal: Principal, taskId: string, changes: TaskUpdate): Promise<void> {
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the document types are mutable arrays
		const ids = await this.change(principal, taskId, 'write', async (task, repository, tx) => {
			const { description, due, involved, name, priority, responsible } = changes;
			const people = { actorId: principal.userId, task, tx };
			const added = responsible === undefined ? [] : await setResponsible(people, responsible);
			if (involved !== undefined) await setInvolved(people, involved);
			const columns = { ...descriptionColumns(description), due, name, priority };
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- holds the document
			if (Object.values(columns).some((value) => value !== undefined)) {
				await repository.update(taskId, columns);
			}
			if (due !== undefined) await recordDue(people, due);
			return notifyAssigned(tx, {
				actorId: principal.userId,
				now: this.clock.now(),
				recipients: added,
				task: { id: taskId, name: name ?? task.name },
			});
		});
		await this.dispatcher.sendNow(ids);
	}

	/**
	 * Ticks a task off. Its section and sub-tasks stay as they are; a done task stays as it is.
	 *
	 * @param principal - Someone with `write`.
	 * @param taskId - The task.
	 */
	public async complete(principal: Principal, taskId: string): Promise<void> {
		await this.change(principal, taskId, 'write', async (task, repository) => {
			if (task.completedAt !== null) return;
			await repository.update(taskId, {
				completedAt: this.clock.now(),
				completedBy: principal.userId,
			});
			await repository.recordEvent({
				actorId: principal.userId,
				kind: 'completed',
				projectId: task.projectId,
				taskId,
			});
		});
	}

	/**
	 * Clears the completion of a task; an open task stays as it is.
	 *
	 * @param principal - Someone with `write`.
	 * @param taskId - The task.
	 */
	public async reopen(principal: Principal, taskId: string): Promise<void> {
		await this.change(principal, taskId, 'write', async (task, repository) => {
			if (task.completedAt === null) return;
			await repository.update(taskId, { completedAt: null, completedBy: null });
			await repository.recordEvent({
				actorId: principal.userId,
				kind: 'reopened',
				projectId: task.projectId,
				taskId,
			});
		});
	}

	/**
	 * @param principal - Someone with `write`.
	 * @param taskId - The task.
	 * @param move - The new place, counted from 0, past the end is the end; another section of the
	 *   project for a task. A sub-task moves only within its parent.
	 * @throws {ApiCodeException} 400 `invalid_request` for a section for a sub-task, 404
	 *   `not_found` for a section that is not in the project.
	 */
	public async move(
		principal: Principal,
		taskId: string,
		move: Readonly<MoveTaskRequest>,
	): Promise<void> {
		await this.change(principal, taskId, 'write', async (task, repository, tx) => {
			const { index, sectionId } = move;
			if (sectionId !== undefined && task.sectionId === null) {
				throw new ApiCodeException(HttpStatus.BAD_REQUEST, 'invalid_request');
			}
			if (sectionId !== undefined && sectionId !== task.sectionId) {
				await moveToSection({ actorId: principal.userId, task, tx }, { index, sectionId });
				return;
			}
			const ids = await others(repository, task);
			await repository.order(ids.toSpliced(index, 0, taskId));
		});
	}

	/**
	 * Copies a task with its sub-tasks within its project. The people of the copies hear about it.
	 *
	 * @param principal - Someone with `write`.
	 * @param taskId - The task.
	 * @param target - The section of the copy of a task; nothing for a sub-task.
	 * @returns The copy's id.
	 * @throws {ApiCodeException} 400 `invalid_request` for a task without a section and a sub-task
	 *   with one, 404 `not_found` for a section that is not in the project.
	 */
	public async duplicate(
		principal: Principal,
		taskId: string,
		target: Readonly<DuplicateTaskRequest>,
	): Promise<string> {
		const { copyId, ids } = await this.change(
			principal,
			taskId,
			'write',
			async (task, _repository, tx) => {
				const { name, projectId } = task;
				const place = copyPlace(task, target.sectionId);
				await placeOf(tx, { projectId, request: { name, ...place } });
				const duplication = { actorId: principal.userId, task, tx };
				const copies = await duplicateTask(duplication, place);
				const notificationIds = await notifyCopies(duplication, copies, this.clock.now());
				return { copyId: copies[0].id, ids: notificationIds };
			},
		);
		await this.dispatcher.sendNow(ids);
		return copyId;
	}

	/**
	 * Deletes a task with its sub-tasks and their files. The project's history keeps its name, the
	 * audit history the amounts. The answer never tells of an amount: the person may not see it.
	 *
	 * @param principal - Someone with `delete`.
	 * @param taskId - The task.
	 */
	public async delete(principal: Principal, taskId: string): Promise<void> {
		const keys = await this.change(principal, taskId, 'delete', async (task, repository, tx) => {
			const { projectId } = task;
			const { userId: actorId } = principal;
			// Before the rows go with the task.
			const taskIds = await withSubtasks(repository, task);
			const files = await createAttachmentsRepository(tx).keysOfTasks(taskIds);
			await recordAmountsRemoved(tx, { actorId, projectId, taskIds });
			const left = await others(repository, task);
			await repository.remove(taskId);
			await repository.order(left);
			await repository.recordEvent({
				actorId,
				data: { name: task.name },
				kind: 'deleted',
				projectId,
				taskId,
			});
			return files;
		});
		await removeFiles(this.storage, keys, this.logger);
	}

	/**
	 * Runs a change of a task of an active project. A task in a project the person cannot see
	 * answers like an unknown one.
	 *
	 * @param principal - The signed-in person.
	 * @param taskId - The task.
	 * @param needed - The level the change needs.
	 * @param change - The change.
	 * @returns What the change returns, after the commit.
	 */
	// oxlint-disable-next-line max-params -- who, what, how much and the change itself
	private async change<T>(
		principal: Principal,
		taskId: string,
		needed: AccessLevel,
		change: Change<T>,
	): Promise<T> {
		return this.tasks.transaction(async (repository, tx) => {
			const found = await repository.findById(taskId);
			if (found === null) throw notFound();
			await createProjectsRepository(tx).lock(found.projectId);
			await this.access.require(principal, found.projectId, needed, { tx, write: true });
			// Read after the lock: another change may have changed or deleted the task meanwhile.
			const task = await repository.findById(taskId);
			if (task === null) throw notFound();
			return change(task, repository, tx);
		});
	}
}
