import { sql } from 'drizzle-orm';

import type { Db } from './client.js';

/**
 * Runs a trivial query.
 *
 * @param db - The database to ask.
 * @returns Whether the query succeeded. Never throws.
 */
export async function pingDb(db: Db): Promise<boolean> {
	try {
		await db.execute(sql`select 1`);
		return true;
	} catch {
		return false;
	}
}
