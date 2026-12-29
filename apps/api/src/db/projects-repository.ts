import type { Db } from '#/db/client';

/** The data access of projects. */
interface ProjectsRepository {
	/**
	 * Runs `fn` in one transaction, with a repository and the database of that transaction.
	 *
	 * @returns What `fn` returns, after the commit.
	 */
	readonly transaction: <T>(
		fn: (repository: ProjectsRepository, tx: Db) => Promise<T>,
	) => Promise<T>;
}

/**
 * Creates the repository on a database, or on a transaction of the caller.
 *
 * @param db - The database.
 * @returns The repository.
 */
function createProjectsRepository(db: Db): ProjectsRepository {
	return {
		async transaction(fn) {
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's transaction, a class
			return db.transaction(async (tx) => fn(createProjectsRepository(tx), tx));
		},
	};
}

export type { ProjectsRepository };
export { createProjectsRepository };
