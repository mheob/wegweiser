import type { TaskEvent } from '@wegweiser/shared';
import { asc, eq } from 'drizzle-orm';

import type { Db } from '#/db/client';
import { taskEvents, tasks } from '#/db/schema';

/** An entry in a task's history. */
interface NewTaskEvent {
	readonly projectId: string;
	readonly taskId: string;
	readonly actorId: string;
	readonly kind: TaskEvent['kind'];
	/** What the entry shows beyond its kind: the new `due` date or `section` name. */
	readonly data?: Readonly<Pick<TaskEvent, 'due' | 'section'>>;
}

/** The data access of tasks. */
interface TasksRepository {
	/**
	 * Runs `fn` in one transaction, with a repository and the database of that transaction.
	 *
	 * @returns What `fn` returns, after the commit.
	 */
	readonly transaction: <T>(fn: (repository: TasksRepository, tx: Db) => Promise<T>) => Promise<T>;
	/** @returns The tasks of the section in their order, each with its project. */
	readonly inSection: (sectionId: string) => Promise<{ id: string; projectId: string }[]>;
	/** Puts a task of a section at a place. The caller keeps the positions without gaps. */
	readonly place: (
		taskId: string,
		place: { readonly sectionId: string; readonly position: number },
	) => Promise<void>;
	readonly recordEvent: (event: NewTaskEvent) => Promise<void>;
}

/**
 * Creates the repository on a database, or on a transaction of the caller.
 *
 * @param db - The database.
 * @returns The repository.
 */
function createTasksRepository(db: Db): TasksRepository {
	return {
		async inSection(sectionId) {
			return db
				.select({ id: tasks.id, projectId: tasks.projectId })
				.from(tasks)
				.where(eq(tasks.sectionId, sectionId))
				.orderBy(asc(tasks.position), asc(tasks.createdAt));
		},

		async place(taskId, place) {
			await db.update(tasks).set(place).where(eq(tasks.id, taskId));
		},

		async recordEvent(event) {
			await db.insert(taskEvents).values(event);
		},

		async transaction(fn) {
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's transaction, a class
			return db.transaction(async (tx) => fn(createTasksRepository(tx), tx));
		},
	};
}

export type { NewTaskEvent, TasksRepository };
export { createTasksRepository };
