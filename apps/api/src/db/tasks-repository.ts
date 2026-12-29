import type { Db } from '#/db/client';

/** The data access of tasks. */
interface TasksRepository {
	/**
	 * Runs `fn` in one transaction, with a repository and the database of that transaction.
	 *
	 * @returns What `fn` returns, after the commit.
	 */
	readonly transaction: <T>(fn: (repository: TasksRepository, tx: Db) => Promise<T>) => Promise<T>;
}

/**
 * Creates the repository on a database, or on a transaction of the caller.
 *
 * @param db - The database.
 * @returns The repository.
 */
function createTasksRepository(db: Db): TasksRepository {
	return {
		async transaction(fn) {
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's transaction, a class
			return db.transaction(async (tx) => fn(createTasksRepository(tx), tx));
		},
	};
}

export type { TasksRepository };
export { createTasksRepository };
