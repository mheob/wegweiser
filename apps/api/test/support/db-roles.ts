import { type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';

import type { Db } from '#/db/client';
import { APP_DB_ROLE } from '#/db/runtime-role';

const rowsSchema = z.object({ rows: z.array(z.unknown()) });

/**
 * Lets the test database act as the app role from now on, as the running app does. Only the tests
 * switch roles: Neon's pooler does not support it.
 *
 * @param db - A migrated PGlite database.
 */
async function becomeAppRole(db: Db): Promise<void> {
	await db.execute(sql.raw(`set role ${APP_DB_ROLE}`));
}

/**
 * Runs something as the owner of the tables, then returns to the app role, also after an error.
 *
 * @param db - The test database, acting as the app role.
 * @param fn - What to run.
 * @returns What `fn` returned.
 */
async function asOwner<T>(db: Db, fn: () => Promise<T>): Promise<T> {
	await db.execute(sql`reset role`);
	try {
		return await fn();
	} finally {
		await becomeAppRole(db);
	}
}

/**
 * Runs a query that no table of the schema describes.
 *
 * @param db - The test database.
 * @param query - The query.
 * @returns Its rows.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's query object
async function queryRows(db: Db, query: SQL): Promise<unknown[]> {
	return rowsSchema.parse(await db.execute(query)).rows;
}

/**
 * The message of the database's own error, below Drizzle's wrapper.
 *
 * @param run - Runs a query that fails.
 * @returns The message, or `no error` when the query succeeded.
 */
async function failureOf(run: () => Promise<unknown>): Promise<string> {
	try {
		await run();
		return 'no error';
	} catch (error) {
		const cause = error instanceof Error ? (error.cause ?? error) : error;
		return cause instanceof Error ? cause.message : String(cause);
	}
}

export { asOwner, becomeAppRole, failureOf, queryRows };
