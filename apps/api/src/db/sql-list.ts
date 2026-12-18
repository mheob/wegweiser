import { type SQL, sql } from 'drizzle-orm';

/**
 * The values of a check constraint. They are constants of the code, so they go into the DDL as
 * literals.
 *
 * @param values - The allowed values.
 * @returns The SQL list `'a', 'b', …`.
 */
export function sqlList(values: readonly string[]): SQL {
	return sql.raw(values.map((value) => `'${value}'`).join(', '));
}
