import { describe, expect, it } from 'vite-plus/test';

import { createTestDb } from '#test/test-db';

describe('migrations', () => {
	it('applies the migrations to an empty database', async () => {
		const db = await createTestDb();
		const result = await db.execute(
			'select count(*)::int as count from drizzle.__drizzle_migrations',
		);

		expect(result).toMatchObject({ rows: [{ count: 1 }] });
	});
});
