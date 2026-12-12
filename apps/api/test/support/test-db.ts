import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';

import type { Db } from '../../src/db/client.js';
import { MIGRATIONS_FOLDER } from '../../src/db/migrate.js';
// Drizzle's relational queries need every table of the schema module.
// oxlint-disable-next-line import/no-namespace
import * as schema from '../../src/db/schema.js';

/**
 * Creates a fresh in-memory Postgres (PGlite, in process) and applies the app's migrations.
 *
 * @returns The migrated database.
 */
export async function createTestDb(): Promise<Db> {
	const db = drizzle({ client: new PGlite(), schema });
	await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
	return db;
}
