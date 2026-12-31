import { PGlite } from '@electric-sql/pglite';
import { vi } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import type { TestApp } from '#test/test-app';

/**
 * @param app - The app under test.
 * @param run - What to watch.
 * @returns How many queries the app sent to the database meanwhile.
 * @throws {TypeError} For another database than PGlite.
 */
export async function countQueries(app: TestApp, run: () => Promise<unknown>): Promise<number> {
	const db = app.get<Db>(DB);
	if (!('$client' in db) || !(db.$client instanceof PGlite)) {
		throw new TypeError('The test database is no PGlite');
	}
	const queries = vi.spyOn(db.$client, 'query');
	try {
		await run();
		return queries.mock.calls.length;
	} finally {
		queries.mockRestore();
	}
}
