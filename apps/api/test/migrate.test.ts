import { readdir, readFile } from 'node:fs/promises';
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

/* oxlint-disable typescript/prefer-readonly-parameter-types -- PGlite is a class */
/**
 * A migration file is plain SQL: drizzle's breakpoint markers are comments.
 *
 * @param client - The database.
 * @param tag - The name of the migration.
 */
async function runMigration(client: PGlite, tag: string): Promise<void> {
	await client.exec(await readFile(path.join(MIGRATIONS_FOLDER, `${tag}.sql`), 'utf8'));
}

/**
 * @param last - The name of a migration.
 * @returns A database with the migrations up to that one, closed after the test.
 */
async function migratedUpTo(last: string): Promise<PGlite> {
	const client = new PGlite();
	onTestFinished(async () => client.close());
	const files = await readdir(MIGRATIONS_FOLDER);
	const tags = files
		.filter((file) => file.endsWith('.sql'))
		.map((file) => file.slice(0, -'.sql'.length))
		.filter((tag) => tag <= last)
		.toSorted();
	for (const tag of tags) {
		// One after the other, in their order.
		// oxlint-disable-next-line no-await-in-loop -- see above
		await runMigration(client, tag);
	}
	return client;
}

/**
 * Entries as the api stored them before 0020: one every week in use, one ended, and one every two
 * weeks, each with a date that was not done and, while in use, an open one.
 */
const OLD_ENTRIES = `
	insert into users (id, name, email)
		values ('00000000-0000-4000-8000-000000000001', 'Erika Beispiel', 'erika@example.org');
	insert into maintenance_entries (name, place, kind, performer, interval_unit, interval_count,
		rhythm_start, report_expected, announce_days, created_by, ended_at)
	select name, 'Gelände', 'own_check', 'board', 'week', count, '2026-11-04', true, 7,
		'00000000-0000-4000-8000-000000000001', ended_at
	from (values ('in use', 1, null::timestamptz), ('ended', 1, now()), ('two weeks', 2, null))
		as old (name, count, ended_at);
	insert into maintenance_dates (entry_id, state, due, original_due, closed_at)
		select id, 'not_done', '2026-11-04', '2026-11-04', now() from maintenance_entries;
	insert into maintenance_dates (entry_id, state, due, original_due)
		select id, 'open', '2026-11-11', '2026-11-11' from maintenance_entries where name = 'in use';
	insert into maintenance_dates (entry_id, state, due, original_due)
		select id, 'open', '2026-11-18', '2026-11-18' from maintenance_entries where name = 'two weeks';
`;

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

	it('turns the dates of weekly entries from before 0020 into weeks', async () => {
		const client = await migratedUpTo('0019_maintenance_files');
		await client.exec(OLD_ENTRIES);

		await runMigration(client, '0020_maintenance_weeks');

		const entries = await client.query(
			`select name, rhythm_start::text, report_expected, announce_days
				from maintenance_entries order by name`,
		);
		const periods = await client.query(
			`select name, from_week::text, to_week::text from maintenance_week_periods
				join maintenance_entries on id = entry_id order by name`,
		);
		const dates = await client.query(
			`select name, state, due::text from maintenance_dates
				join maintenance_entries on maintenance_entries.id = entry_id order by name, due`,
		);

		expect(entries.rows).toStrictEqual([
			{ announce_days: null, name: 'ended', report_expected: false, rhythm_start: '2026-11-04' },
			{ announce_days: null, name: 'in use', report_expected: false, rhythm_start: '2026-11-09' },
			{ announce_days: 7, name: 'two weeks', report_expected: true, rhythm_start: '2026-11-04' },
		]);
		expect(periods.rows).toStrictEqual([
			{ from_week: '2026-11-09', name: 'in use', to_week: null },
		]);
		expect(dates.rows).toStrictEqual([
			{ due: '2026-11-04', name: 'ended', state: 'not_done' },
			{ due: '2026-11-04', name: 'in use', state: 'not_done' },
			{ due: '2026-11-04', name: 'two weeks', state: 'not_done' },
			{ due: '2026-11-18', name: 'two weeks', state: 'open' },
		]);
	});
});
