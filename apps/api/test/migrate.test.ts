import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it, onTestFinished } from 'vite-plus/test';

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

	it('gives a person who exists before 0002 the language German', async () => {
		const client = new PGlite();
		onTestFinished(async () => client.close());
		// A migration file is plain SQL: drizzle's breakpoint markers are comments.
		const run = async (file: string): Promise<void> => {
			await client.exec(await readFile(path.join(MIGRATIONS_FOLDER, file), 'utf8'));
		};
		await run('0000_baseline.sql');
		await run('0001_auth.sql');
		await client.exec(
			"insert into users (name, email) values ('Erika Beispiel', 'erika@example.org')",
		);
		await run('0002_locale.sql');
		const rows = await client.query('select locale from users');

		expect(rows.rows).toStrictEqual([{ locale: 'de' }]);
		await expect(
			client.exec("update users set locale = 'xx' where email = 'erika@example.org'"),
		).rejects.toThrow(/users_locale_check/u);
	});
});
