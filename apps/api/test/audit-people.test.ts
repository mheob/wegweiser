import {
	API_PATHS,
	type AuditEntry,
	type Role,
	auditListResponseSchema,
	personListResponseSchema,
} from '@wegweiser/shared';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { appendAudit } from '#/db/audit';
import { DB, type Db } from '#/db/client';
import { UsersService } from '#/users/users.service';
import { asOwner } from '#test/db-roles';
import { captureLogs } from '#test/logs';
import { createTestApp, type TestApp } from '#test/test-app';
import { type SignedIn, answerOf, createUser, signedIn, write } from '#test/users';

/** An entry, to read only. */
type ReadEntry = Readonly<{ action: AuditEntry['action']; data: unknown }>;

const USERS = API_PATHS.users;
const MAX = { email: 'max@example.org', name: 'Max Muster', roles: ['property_management'] };

/**
 * @param current - The app under test.
 * @param cookie - The session.
 * @param query - The query string.
 * @returns The response of `GET /api/audit/people`.
 */
async function read(current: TestApp, cookie: string, query = ''): Promise<request.Response> {
	return request(current.getHttpServer())
		.get(`${API_PATHS.auditPeople}${query}`)
		.set('Cookie', cookie);
}

/**
 * @param current - The app under test.
 * @param cookie - The session of an admin.
 * @returns The entries of the first page.
 */
async function entries(current: TestApp, cookie: string): Promise<readonly ReadEntry[]> {
	const res = await read(current, cookie);

	expect(res.status).toBe(200);

	return auditListResponseSchema.parse(res.body).entries;
}

/**
 * @param current - The app under test.
 * @param cookie - The session of an admin.
 * @param person - The person and their new roles.
 * @param person.id - The person.
 * @param person.roles - The new roles.
 * @returns The status of the answer.
 */
async function setRoles(
	current: TestApp,
	cookie: string,
	person: { readonly id: string; readonly roles: readonly Role[] },
): Promise<number> {
	const res = await write(current, cookie, ['put', `${USERS}/${person.id}/roles`]).send({
		roles: person.roles,
	});
	return res.status;
}

describe('people history (GET /api/audit/people)', () => {
	let app: TestApp | undefined;

	/**
	 * Starts the app with the signed-in Admin Erika Beispiel.
	 *
	 * @returns The app and the admin.
	 */
	async function start(): Promise<{ app: TestApp; erika: SignedIn }> {
		app = await createTestApp();
		const erika = await signedIn(app, { name: 'Erika Beispiel', roles: ['admin', 'board'] });
		return { app, erika };
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
		vi.restoreAllMocks();
	});

	it('an invitation is recorded', async () => {
		const { app: current, erika } = await start();
		await write(current, erika.cookie, ['post', USERS]).send(MAX).expect(201);
		const [entry] = await entries(current, erika.cookie);

		expect(entry).toMatchObject({
			action: 'user.invited',
			actor: { id: erika.id, name: 'Erika Beispiel' },
			data: { roles: ['property_management'] },
			subject: { name: 'Max Muster', type: 'user' },
		});
	});

	it('a role change records before and after', async () => {
		const { app: current, erika } = await start();
		const max = await createUser(current, { roles: ['property_management'] });

		await expect(setRoles(current, erika.cookie, { id: max.id, roles: ['board'] })).resolves.toBe(
			204,
		);

		const [entry] = await entries(current, erika.cookie);

		expect(entry).toMatchObject({
			action: 'user.roles_changed',
			data: { after: ['board'], before: ['property_management'] },
			subject: { id: max.id },
		});
	});

	it('lists the roles in their fixed order', async () => {
		const { app: current, erika } = await start();
		const max = await createUser(current, { roles: ['property_management'] });
		await setRoles(current, erika.cookie, { id: max.id, roles: ['admin', 'board'] });
		const [entry] = await entries(current, erika.cookie);

		expect(entry.data).toStrictEqual({
			after: ['board', 'admin'],
			before: ['property_management'],
		});
	});

	it('an unchanged role list records nothing', async () => {
		const { app: current, erika } = await start();
		const max = await createUser(current, { roles: ['admin', 'board'] });

		await expect(
			setRoles(current, erika.cookie, { id: max.id, roles: ['admin', 'board'] }),
		).resolves.toBe(204);
		await expect(entries(current, erika.cookie)).resolves.toHaveLength(0);
	});

	it('a refused change records nothing', async () => {
		const { app: current, erika } = await start();

		await expect(setRoles(current, erika.cookie, { id: erika.id, roles: ['board'] })).resolves.toBe(
			409,
		);
		await expect(entries(current, erika.cookie)).resolves.toHaveLength(0);
	});

	it('a change without its entry is rolled back', async () => {
		const { app: current, erika } = await start();
		const max = await createUser(current, { roles: ['property_management'] });
		const db = current.get<Db>(DB);
		await asOwner(db, async () =>
			db.execute(sql`revoke insert on audit_entries from wegweiser_app`),
		);
		captureLogs();

		await expect(setRoles(current, erika.cookie, { id: max.id, roles: ['board'] })).resolves.toBe(
			500,
		);

		const res = await request(current.getHttpServer()).get(USERS).set('Cookie', erika.cookie);
		const { people } = personListResponseSchema.parse(res.body);

		expect(
			people.find((person: Readonly<{ id: string }>) => person.id === max.id)?.roles,
		).toStrictEqual(['property_management']);
	});

	it('the first admin is recorded without an actor', async () => {
		app = await createTestApp();
		const max = { email: MAX.email, name: MAX.name };
		await app.get(UsersService).inviteFirstAdmin(max);
		const erika = await signedIn(app, { name: 'Erika Beispiel' });
		const [entry] = await entries(app, erika.cookie);

		expect(entry).toMatchObject({
			action: 'user.invited',
			actor: null,
			data: { roles: ['board', 'admin'] },
			subject: { name: 'Max Muster' },
		});
	});

	it('reset, deactivation and reactivation are recorded', async () => {
		const { app: current, erika } = await start();
		const max = await createUser(current);
		for (const step of ['reset', 'deactivate', 'reactivate']) {
			// oxlint-disable-next-line no-await-in-loop -- one after another, as an admin does it
			await write(current, erika.cookie, ['post', `${USERS}/${max.id}/${step}`]).send({});
		}
		const all = await entries(current, erika.cookie);

		expect(all.map((entry: ReadEntry) => entry.action)).toStrictEqual([
			'user.reactivated',
			'user.deactivated',
			'user.access_reset',
		]);
	});

	it('deactivating someone twice records it once', async () => {
		const { app: current, erika } = await start();
		const max = await createUser(current, { deactivated: true });
		await write(current, erika.cookie, ['post', `${USERS}/${max.id}/deactivate`]).expect(204);

		await expect(entries(current, erika.cookie)).resolves.toHaveLength(0);
	});

	it('only admins read the history', async () => {
		app = await createTestApp();
		const paula = await signedIn(app, { name: 'Paula Probe', roles: ['board'] });

		expect(answerOf(await read(app, paula.cookie))).toStrictEqual({
			body: { error: 'forbidden' },
			status: 403,
		});
	});

	it('pages through the history', async () => {
		const { app: current, erika } = await start();
		const db = current.get<Db>(DB);
		for (let index = 0; index < 60; index += 1) {
			// oxlint-disable-next-line no-await-in-loop -- the ids rise in this order
			await appendAudit(db, {
				action: 'user.access_reset',
				actorId: erika.id,
				data: {},
				subject: { id: erika.id, type: 'user' },
			});
		}
		const firstRes = await read(current, erika.cookie);
		const first = auditListResponseSchema.parse(firstRes.body);

		expect(first.entries).toHaveLength(50);
		expect(first.nextBefore).toBe(first.entries[49].id);

		const query = `?before=${String(first.nextBefore)}`;
		const secondRes = await read(current, erika.cookie, query);
		const second = auditListResponseSchema.parse(secondRes.body);

		expect(second.entries).toHaveLength(10);
		expect(second.nextBefore).toBeNull();
		expect(BigInt(second.entries[0].id)).toBeLessThan(BigInt(first.entries[49].id));
	});

	it('refuses a page mark that is no id', async () => {
		const { app: current, erika } = await start();

		expect(answerOf(await read(current, erika.cookie, '?before=x'))).toStrictEqual({
			body: { error: 'invalid_request' },
			status: 400,
		});
	});
});
