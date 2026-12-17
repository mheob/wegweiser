import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { TestProject } from 'vite-plus/test/node';

import { MIGRATIONS_FOLDER } from '#/db/migrate';

declare module 'vite-plus/test' {
	export interface ProvidedContext {
		/** The path of a tarball of a database with every migration applied. */
		migratedDbDump: string;
	}
}

/**
 * Migrates a database and dumps it to a tarball in `dir`.
 *
 * @param dir - The directory for the tarball.
 * @returns The path of the tarball.
 */
async function writeDump(dir: string): Promise<string> {
	const client = new PGlite();
	await migrate(drizzle({ client }), { migrationsFolder: MIGRATIONS_FOLDER });
	const dump = await client.dumpDataDir('none');
	await client.close();
	const file = path.join(dir, `migrated-${randomUUID()}.tar`);
	await writeFile(file, new Uint8Array(await dump.arrayBuffer()));
	return file;
}

/**
 * Migrates one database for the whole run and dumps it to a file, so that no test file has to
 * start Postgres and run the migrations again (`createTestDb` loads the dump). In watch mode the
 * dump is rebuilt before every rerun, so a changed migration never meets an old dump.
 *
 * @param project - Vitest's project, which hands the dump's path to the test workers.
 * @returns A teardown that removes the dump.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Vitest's class
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
	const dir = await mkdtemp(path.join(tmpdir(), 'wegweiser-pglite-'));
	project.provide('migratedDbDump', await writeDump(dir));
	project.onTestsRerun(async () => {
		project.provide('migratedDbDump', await writeDump(dir));
	});
	return async () => {
		await rm(dir, { force: true, recursive: true });
	};
}
