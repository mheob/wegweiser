import { API_PATHS } from '@wegweiser/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import { users } from '#/db/schema';
import { asOwner, becomeAppRole, failureOf, queryRows } from '#test/db-roles';
import { captureLogs } from '#test/logs';
import { createTestApp, type TestApp } from '#test/test-app';
import { createTestDb } from '#test/test-db';
import { createUser } from '#test/users';

/**
 * Creates the append-only table `probe_ledger`, which exists only in the test.
 *
 * @param db - The database, acting as the owner.
 */
async function createLedger(db: Db): Promise<void> {
	await db.execute(sql`
		create table probe_ledger (id bigint generated always as identity primary key, note text)
	`);
	await db.execute(sql`select wegweiser_make_append_only('probe_ledger')`);
}

/**
 * Stands in for a query to a database that does not answer.
 *
 * @returns A promise that never settles.
 */
async function neverSettles(): Promise<never> {
	// oxlint-disable-next-line promise/avoid-new -- nothing settles it, on purpose
	return new Promise(() => {
		// never resolves or rejects
	});
}

/**
 * Stands in for a query to a database that is down.
 *
 * @throws {Error} Always.
 */
async function fails(): Promise<never> {
	await Promise.resolve();
	throw new Error('down');
}

describe('the runtime role', () => {
	let app: TestApp | undefined;

	/**
	 * Starts the app, which acts as the app role, and keeps it for `afterEach`.
	 *
	 * @returns The app and its database.
	 */
	async function start(): Promise<{ app: TestApp; db: Db }> {
		app = await createTestApp();
		return { app, db: app.get<Db>(DB) };
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
		vi.restoreAllMocks();
	});

	it('the app role works on normal tables', async () => {
		const current = await start();
		const { id } = await createUser(current.app);
		await current.db.update(users).set({ name: 'Max Muster' }).where(eq(users.id, id));
		const role = await queryRows(current.db, sql`select current_user::text as role`);

		expect(role).toStrictEqual([{ role: 'wegweiser_app' }]);
		await expect(current.db.select({ name: users.name }).from(users)).resolves.toStrictEqual([
			{ name: 'Max Muster' },
		]);
	});

	it('an append-only table refuses changes from the app role', async () => {
		const { db } = await start();
		await asOwner(db, async () => createLedger(db));
		// Also proves the grant on the identity's sequence.
		await db.execute(sql`insert into probe_ledger (note) values ('Beispiel')`);

		await expect(
			failureOf(async () => db.execute(sql`update probe_ledger set note = 'x'`)),
		).resolves.toContain('permission denied');
		await expect(
			failureOf(async () => db.execute(sql`delete from probe_ledger`)),
		).resolves.toContain('permission denied');
		await expect(failureOf(async () => db.execute(sql`truncate probe_ledger`))).resolves.toContain(
			'permission denied',
		);
	});

	it('the trigger stops the owner too', async () => {
		const { db } = await start();
		const failures = await asOwner(db, async () => {
			await createLedger(db);
			await db.execute(sql`insert into probe_ledger (note) values ('Beispiel')`);
			return [
				await failureOf(async () => db.execute(sql`update probe_ledger set note = 'x'`)),
				await failureOf(async () => db.execute(sql`delete from probe_ledger`)),
				await failureOf(async () => db.execute(sql`truncate probe_ledger`)),
			];
		});

		expect(failures).toStrictEqual([
			'probe_ledger is append-only',
			'probe_ledger is append-only',
			'probe_ledger is append-only',
		]);
	});

	it('new tables get the app grants', async () => {
		const { db } = await start();
		await asOwner(db, async () => db.execute(sql`create table probe_later (id integer)`));
		const result = await queryRows(
			db,
			sql`
			select has_table_privilege('wegweiser_app', 'probe_later', 'DELETE') as may_delete,
				has_table_privilege('wegweiser_app', 'probe_later', 'TRUNCATE') as may_truncate
		`,
		);

		expect(result).toStrictEqual([{ may_delete: true, may_truncate: false }]);
	});
});

describe('the role check at the start', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
		vi.restoreAllMocks();
	});

	it('refuses a role that can change append-only tables', async () => {
		const logs = captureLogs();
		const db = await createTestDb();
		await createLedger(db);

		await expect(createTestApp({ db })).rejects.toThrow('APP_DATABASE_URL');

		await becomeAppRole(db);
		app = await createTestApp({ db });

		expect(logs()).not.toContain('Could not check the database role');
	});

	it.each([
		['fails', fails],
		['does not answer', neverSettles],
	])('starts when the database %s', async (_case, execute) => {
		const logs = captureLogs();
		// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the check and the health route call only `execute`
		app = await createTestApp({ db: { execute } as unknown as Db });
		const res = await request(app.getHttpServer()).get(API_PATHS.health).timeout(5000);

		expect(res.status).toBe(503);
		expect(logs()).toContain('Could not check the database role');
	});
});
