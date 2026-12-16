import { Logger } from '@nestjs/common';
import { type NodePgDatabase, drizzle } from 'drizzle-orm/node-postgres';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';

// Drizzle's relational queries need every table of the schema module.
// oxlint-disable-next-line import/no-namespace
import * as schema from '#/db/schema';

const TIMEOUT_MS = 5000;
const MAX_CONNECTIONS = 5;

const logger = new Logger('Database');

/** The database as the app sees it; node-postgres (production) and PGlite (tests) both fit it. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/** A `Db` on a node-postgres pool, as `createDb` returns it. */
export type PooledDb = NodePgDatabase<typeof schema> & { $client: Pool };

/** Injection token for the app's `Db`. */
export const DB = Symbol('DB');

/**
 * Connects to Postgres through a node-postgres pool. Few connections and a short idle timeout suit
 * a serverless function with a handful of users; Neon's pooler does the rest.
 *
 * @param databaseUrl - The pooled connection URL.
 * @returns The database.
 */
export function createDb(databaseUrl: string): PooledDb {
	const pool = new Pool({
		connectionString: databaseUrl,
		connectionTimeoutMillis: TIMEOUT_MS,
		idleTimeoutMillis: TIMEOUT_MS,
		max: MAX_CONNECTIONS,
	});
	// An idle connection that dies (Postgres or Neon restarts or closes it) emits `error` on the pool.
	// Unhandled, that would end the process; the next query opens a new connection instead. Only the
	// message is logged, never the connection URL.
	pool.on('error', (error: Readonly<Error>) => {
		logger.error(`Idle database connection failed: ${error.message}`);
	});
	return drizzle({ client: pool, schema });
}

/**
 * Ends the pool of a database from `createDb`. Any other `Db` (PGlite or a stub in tests) is left
 * alone.
 *
 * @param db - The database to close.
 */
export async function closeDb(db: Db): Promise<void> {
	if ('$client' in db && db.$client instanceof Pool) {
		await db.$client.end();
	}
}
