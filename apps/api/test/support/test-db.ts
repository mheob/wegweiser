import { openAsBlob } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { inject, onTestFinished } from 'vite-plus/test';
import { z } from 'zod';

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
	const { client, db } = await migrateFromScratch();
	onTestFinished(async () => client.close());
	return db;
}

// The dump is read once per test file (Vitest loads this module once per file).
const cache: { dump?: Promise<Blob> } = {};

/**
 * The number of migrations in drizzle-kit's journal.
 *
 * @returns How many migrations the folder holds.
 */
async function journalLength(): Promise<number> {
	const text = await readFile(path.join(MIGRATIONS_FOLDER, 'meta/_journal.json'), 'utf8');
	const journal = z.object({ entries: z.array(z.unknown()) }).parse(JSON.parse(text));
	return journal.entries.length;
}

/**
 * Creates an isolated, migrated in-memory Postgres for one test. Starting Postgres and migrating
 * it take the most of the time of a test app, so the global setup (`global-setup.ts`) does both
 * once per run and every call loads that dump into a new PGlite. A test never shares data with
 * another one. It is closed after the test and its `afterEach` hooks: each PGlite holds a Postgres of
 * its own, hundreds of megabytes, and unclosed ones pile up until a CI runner runs out of memory.
 *
 * @returns A migrated database of its own.
 */
async function createTestDb(): Promise<Db> {
	cache.dump ??= openAsBlob(inject('migratedDbDump'));
	const client = new PGlite({ loadDataDir: await cache.dump });
	onTestFinished(async () => client.close());
	const db = drizzle({ client, schema });
	// A guard against a dump that is older than the migrations folder.
	const applied = await db.execute(
		'select count(*)::int as count from drizzle.__drizzle_migrations',
	);
	const expected = await journalLength();
	if (JSON.stringify(applied.rows) !== JSON.stringify([{ count: expected }])) {
		throw new Error(
			`The test database dump is stale: the journal has ${String(expected)} migrations`,
		);
	}
	return db;
}

export { createMigratedTestDb, createTestDb };
