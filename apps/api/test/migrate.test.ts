import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { MIGRATIONS_FOLDER } from '#/db/migrate';
import { createMigratedTestDb } from '#test/test-db';

/**
 * The number of migrations in drizzle-kit's journal.
 *
 * @returns How many migrations the folder holds.
 */
async function journalLength(): Promise<number> {
	const journal: unknown = JSON.parse(
		await readFile(path.join(MIGRATIONS_FOLDER, 'meta/_journal.json'), 'utf8'),
	);
	if (typeof journal !== 'object' || journal === null || !('entries' in journal)) return 0;
	return Array.isArray(journal.entries) ? journal.entries.length : 0;
}

describe('migrations', () => {
	it('applies the migrations to an empty database', async () => {
		const db = await createMigratedTestDb();
		const result = await db.execute(
			'select count(*)::int as count from drizzle.__drizzle_migrations',
		);

		expect(result).toMatchObject({ rows: [{ count: await journalLength() }] });
	});
});
