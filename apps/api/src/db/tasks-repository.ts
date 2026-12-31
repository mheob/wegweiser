import type { AssigneeRole, PersonRef, Priority, TaskEvent } from '@wegweiser/shared';
import { and, asc, eq, inArray, isNull, ne } from 'drizzle-orm';

import type { Db } from '#/db/client';
import { PERSON_COLUMNS, type PersonRow, personRef } from '#/db/projects-repository';
import { projects, taskAssignees, taskEvents, taskParticipants, tasks, users } from '#/db/schema';

interface TaskRecord extends Readonly<
	Omit<typeof tasks.$inferSelect, 'completedAt' | 'createdAt'>
> {
	readonly completedAt: Readonly<Date> | null;
	readonly createdAt: Readonly<Date>;
}

/** Where a task stands: in a section, or under its parent. */
type TaskPlace = { readonly sectionId: string } | { readonly parentId: string };

/** A person or a role that is responsible for a task. */
type AssigneeRecord =
	| { readonly taskId: string; readonly userId: string; readonly role: null }
	| { readonly taskId: string; readonly userId: null; readonly role: AssigneeRole };

type NewTask = TaskPlace & {
	readonly projectId: string;
	readonly name: string;
	readonly position: number;
	readonly createdBy: string;
	readonly description?: string;
	readonly descriptionDoc?: unknown;
	readonly priority?: Priority;
};

/** The columns of a task that change; only those given do. */
interface TaskChanges {
	readonly name?: string;
	readonly description?: string;
	readonly descriptionDoc?: unknown;
	readonly due?: string | null;
	readonly priority?: Priority;
	readonly completedAt?: Readonly<Date> | null;
	readonly completedBy?: string | null;
}

/** What an entry of a task's history stores beyond its kind: values and ids, never names of people. */
type EventData = Pick<TaskEvent, 'due' | 'section'> & {
	readonly author?: string;
	/** The id of the file of an `attachment…` entry. */
	readonly attachment?: string;
	/** The id of the field of a `field` entry. */
	readonly field?: string;
};

/** An entry in a task's history, or the `deleted` entry of the project's. */
interface NewTaskEvent {
	readonly projectId: string;
	readonly taskId: string;
	readonly actorId: string;
	readonly kind: TaskEvent['kind'] | 'deleted';
	/**
	 * What the entry shows beyond its kind: the new `due` date or `section` name, the id of a deleted
	 * comment's `author`, of a file's `attachment` or of a `field`, or the `name`.
	 */
	readonly data?: Readonly<EventData & { readonly name?: string }>;
}

/** An entry in a task's history, as stored. */
interface TaskEventRecord {
	readonly id: string;
	readonly at: Readonly<Date>;
	readonly actor: PersonRef;
	readonly kind: TaskEvent['kind'];
	readonly data: Readonly<EventData>;
}

/** The data access of tasks. */
interface TasksRepository {
	/**
	 * Runs `fn` in one transaction, with a repository and the database of that transaction.
	 *
	 * @returns What `fn` returns, after the commit.
	 */
	readonly transaction: <T>(fn: (repository: TasksRepository, tx: Db) => Promise<T>) => Promise<T>;
	/** @returns The task, or `null`. The id must be a UUID. */
	readonly findById: (taskId: string) => Promise<TaskRecord | null>;
	/** @returns Those of these tasks that exist, in any order. The ids must be UUIDs. */
	readonly findByIds: (taskIds: readonly string[]) => Promise<TaskRecord[]>;
	/** @returns Every task and sub-task of the project, by position. */
	readonly ofProject: (projectId: string) => Promise<TaskRecord[]>;
	/** @returns Every task and sub-task of these projects. */
	readonly ofProjects: (projectIds: readonly string[]) => Promise<TaskRecord[]>;
	/** @returns The open tasks and sub-tasks due on this day, in projects that are not archived. */
	readonly openDueOn: (due: string) => Promise<{ id: string; name: string; projectId: string }[]>;
	/** @returns The ids of the tasks the person is involved in. */
	readonly involving: (userId: string) => Promise<string[]>;
	/** @returns The project's tasks in the section or under the parent, in their order. */
	readonly siblings: (projectId: string, place: TaskPlace) => Promise<TaskRecord[]>;
	/** @returns The tasks of the section in their order, each with its project. */
	readonly inSection: (sectionId: string) => Promise<{ id: string; projectId: string }[]>;
	/** @returns The new task's id. */
	readonly create: (task: NewTask) => Promise<string>;
	/** Changes at least one column. */
	readonly update: (taskId: string, changes: TaskChanges) => Promise<void>;
	/** Deletes the task with its sub-tasks. */
	readonly remove: (taskId: string) => Promise<void>;
	/** Puts a task of a section at a place. The caller keeps the positions without gaps. */
	readonly place: (
		taskId: string,
		place: { readonly sectionId: string; readonly position: number },
	) => Promise<void>;
	/** Numbers the tasks of one section or parent from 0 in the given order. */
	readonly order: (taskIds: readonly string[]) => Promise<void>;
	readonly assignees: (taskIds: readonly string[]) => Promise<AssigneeRecord[]>;
	/** @returns The ids of the people involved in the task. */
	readonly participants: (taskId: string) => Promise<string[]>;
	/** Replaces who is responsible. Only inside `transaction`. */
	readonly replaceAssignees: (
		taskId: string,
		assignees: { readonly userIds: readonly string[]; readonly roles: readonly AssigneeRole[] },
	) => Promise<void>;
	/** Replaces who is involved. Only inside `transaction`. */
	readonly replaceParticipants: (taskId: string, userIds: readonly string[]) => Promise<void>;
	/** @returns The people with these ids, unsorted. */
	readonly people: (userIds: readonly string[]) => Promise<PersonRef[]>;
	/** @returns The task's history, oldest first, without its deletion. */
	readonly events: (taskId: string) => Promise<TaskEventRecord[]>;
	readonly recordEvent: (event: NewTaskEvent) => Promise<void>;
}

/**
 * @param db - The database, or a transaction.
 * @param taskId - The task.
 * @returns Its history, oldest first.
 */
async function listEvents(db: Db, taskId: string): Promise<TaskEventRecord[]> {
	const rows = await db
		.select({
			...PERSON_COLUMNS,
			data: taskEvents.data,
			eventId: taskEvents.id,
			kind: taskEvents.kind,
			occurredAt: taskEvents.occurredAt,
		})
		.from(taskEvents)
		.innerJoin(users, eq(users.id, taskEvents.actorId))
		.where(and(eq(taskEvents.taskId, taskId), ne(taskEvents.kind, 'deleted')))
		.orderBy(asc(taskEvents.id));
	return rows.map(
		(
			row: PersonRow & {
				readonly data: unknown;
				readonly eventId: bigint;
				readonly kind: TaskEvent['kind'] | 'deleted';
				readonly occurredAt: Readonly<Date>;
			},
		) => ({
			actor: personRef(row),
			at: row.occurredAt,
			// `recordEvent` is the only writer of `data`.
			// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see above
			data: row.data as TaskEventRecord['data'],
			id: String(row.eventId),
			// The query leaves `deleted` out.
			// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see above
			kind: row.kind as TaskEvent['kind'],
		}),
	);
}

/**
 * Creates the repository on a database, or on a transaction of the caller.
 *
 * @param db - The database.
 * @returns The repository.
 */
function createTasksRepository(db: Db): TasksRepository {
	return {
		async assignees(taskIds) {
			const rows = await db
				.select()
				.from(taskAssignees)
				.where(inArray(taskAssignees.taskId, [...taskIds]));
			// The table's check: exactly one of the person and the role.
			// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see above
			return rows as AssigneeRecord[];
		},

		async create(task) {
			const [{ id }] = await db.insert(tasks).values(task).returning({ id: tasks.id });
			return id;
		},

		async events(taskId) {
			return listEvents(db, taskId);
		},

		async findById(taskId) {
			const rows = await db.select().from(tasks).where(eq(tasks.id, taskId));
			return rows.at(0) ?? null;
		},

		async findByIds(taskIds) {
			return db
				.select()
				.from(tasks)
				.where(inArray(tasks.id, [...taskIds]));
		},

		async inSection(sectionId) {
			return db
				.select({ id: tasks.id, projectId: tasks.projectId })
				.from(tasks)
				.where(eq(tasks.sectionId, sectionId))
				.orderBy(asc(tasks.position), asc(tasks.createdAt));
		},

		async ofProject(projectId) {
			return db
				.select()
				.from(tasks)
				.where(eq(tasks.projectId, projectId))
				.orderBy(asc(tasks.position), asc(tasks.createdAt));
		},

		async ofProjects(projectIds) {
			return db
				.select()
				.from(tasks)
				.where(inArray(tasks.projectId, [...projectIds]));
		},

		async involving(userId) {
			const rows = await db
				.select({ taskId: taskParticipants.taskId })
				.from(taskParticipants)
				.where(eq(taskParticipants.userId, userId));
			return rows.map((row: Readonly<{ taskId: string }>) => row.taskId);
		},

		async openDueOn(due) {
			return db
				.select({ id: tasks.id, name: tasks.name, projectId: tasks.projectId })
				.from(tasks)
				.innerJoin(projects, eq(projects.id, tasks.projectId))
				.where(and(eq(tasks.due, due), isNull(tasks.completedAt), isNull(projects.archivedAt)));
		},

		async order(taskIds) {
			for (const [position, id] of taskIds.entries()) {
				// oxlint-disable-next-line no-await-in-loop -- one transaction has one connection
				await db.update(tasks).set({ position }).where(eq(tasks.id, id));
			}
		},

		async participants(taskId) {
			const rows = await db
				.select({ userId: taskParticipants.userId })
				.from(taskParticipants)
				.where(eq(taskParticipants.taskId, taskId));
			return rows.map((row: Readonly<{ userId: string }>) => row.userId);
		},

		async people(userIds) {
			const rows = await db
				.select(PERSON_COLUMNS)
				.from(users)
				.where(inArray(users.id, [...userIds]));
			return rows.map((row: PersonRow) => personRef(row));
		},

		async place(taskId, place) {
			await db.update(tasks).set(place).where(eq(tasks.id, taskId));
		},

		async recordEvent(event) {
			await db.insert(taskEvents).values(event);
		},

		async remove(taskId) {
			await db.delete(tasks).where(eq(tasks.id, taskId));
		},

		async replaceAssignees(taskId, assignees) {
			await db.delete(taskAssignees).where(eq(taskAssignees.taskId, taskId));
			const rows = [
				...assignees.userIds.map((userId) => ({ taskId, userId })),
				...assignees.roles.map((role) => ({ role, taskId })),
			];
			if (rows.length > 0) await db.insert(taskAssignees).values(rows);
		},

		async replaceParticipants(taskId, userIds) {
			await db.delete(taskParticipants).where(eq(taskParticipants.taskId, taskId));
			const rows = userIds.map((userId) => ({ taskId, userId }));
			if (rows.length > 0) await db.insert(taskParticipants).values(rows);
		},

		async siblings(projectId, place) {
			const at =
				'sectionId' in place
					? eq(tasks.sectionId, place.sectionId)
					: eq(tasks.parentId, place.parentId);
			return db
				.select()
				.from(tasks)
				.where(and(eq(tasks.projectId, projectId), at))
				.orderBy(asc(tasks.position), asc(tasks.createdAt));
		},

		async transaction(fn) {
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's transaction, a class
			return db.transaction(async (tx) => fn(createTasksRepository(tx), tx));
		},

		async update(taskId, changes) {
			await db.update(tasks).set(changes).where(eq(tasks.id, taskId));
		},
	};
}

export type {
	AssigneeRecord,
	NewTaskEvent,
	TaskChanges,
	TaskEventRecord,
	TaskPlace,
	TaskRecord,
	TasksRepository,
};
export { createTasksRepository };
