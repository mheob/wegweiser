import path from 'node:path';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client } from 'pg';

import { readDatabaseConfig } from '#/config';
import { normalizeStoredPhones } from '#/db/phone-format';
// oxlint-disable-next-line import/no-namespace -- Drizzle takes the schema as a whole
import * as schema from '#/db/schema';

// Two levels below `apps/api`, both as `src/db/migrate.ts` (tests) and as `dist/db/migrate.js`.
const MIGRATIONS_FOLDER = path.resolve(import.meta.dirname, '../../drizzle');

/**
 * Applies the pending migrations from `MIGRATIONS_FOLDER`, then rewrites what SQL cannot.
 *
 * @param databaseUrl - The connection URL of the database to migrate.
 */
async function migrateDatabase(databaseUrl: string): Promise<void> {
	const client = new Client({ connectionString: databaseUrl });
	await client.connect();
	try {
		const db = drizzle({ client, schema });
		await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
		await normalizeStoredPhones(db);
	} finally {
		await client.end();
	}
}

// `node dist/db/migrate.js` (deploy workflow, Docker start) migrates the configured database.
if (import.meta.main) {
	try {
		// The app reads its environment only through `config.ts`.
		// oxlint-disable-next-line node/no-process-env
		await migrateDatabase(readDatabaseConfig(process.env).databaseUrl);
	} catch (error) {
		console.error(error);
		process.exitCode = 1;
	}
}

export { MIGRATIONS_FOLDER, migrateDatabase };
