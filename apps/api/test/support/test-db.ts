import { openAsBlob } from 'node:fs';

import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { inject } from 'vite-plus/test';

import type { Db } from '#/db/client';
import { MIGRATIONS_FOLDER } from '#/db/migrate';
// Drizzle's relational queries need every table of the schema module.
// oxlint-disable-next-line import/no-namespace
import * as schema from '#/db/schema';

/**
 * Creates a fresh in-memory Postgres (PGlite, in process) and applies all migrations to it.
 *
 * @returns The PGlite instance and its Drizzle handle.
 */
async function migrateFromScratch(): Promise<{ client: PGlite; db: Db }> {
	const client = new PGlite();
	const db = drizzle({ client, schema });
	await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
	return { client, db };
}

/**
 * Migrates an empty database, with no sharing. `migrate.test.ts` uses it to prove the migrations
 * from scratch; every other test calls `createTestDb`.
 *
 * @returns The migrated database.
 */
async function createMigratedTestDb(): Promise<Db> {
	const { db } = await migrateFromScratch();
	return db;
}

// The dump is read once per test file (Vitest loads this module once per file).
const cache: { dump?: Promise<Blob> } = {};

/**
 * Creates an isolated, migrated in-memory Postgres for one test. Starting Postgres and migrating
 * it take the most of the time of a test app, so the global setup (`global-setup.ts`) does both
 * once per run and every call loads that dump into a new PGlite. A test never shares data with
 * another one.
 *
 * @returns A migrated database of its own.
 */
async function createTestDb(): Promise<Db> {
	cache.dump ??= openAsBlob(inject('migratedDbDump'));
	const client = new PGlite({ loadDataDir: await cache.dump });
	return drizzle({ client, schema });
}

export { createMigratedTestDb, createTestDb };
