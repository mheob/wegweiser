import { API_PATHS, type Role } from '@wegweiser/shared';
import { eq, sql } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import { type NewNotification, notify } from '#/db/notifications';
import { notificationDeliveries, notifications, userRoles } from '#/db/schema';
import type { NotificationData } from '#/notifications/notification-kinds';
import { asOwner } from '#test/db-roles';
import { captureLogs } from '#test/logs';
import { createTestApp, type TestApp } from '#test/test-app';
import { createUser, signedIn, write } from '#test/users';

const NOW = new Date('2027-01-15T10:00:00Z');

/**
 * @param recipients - The people to notify.
 * @param actorId - Who acted.
 * @returns A notification about changed roles.
 */
function rolesChanged(
	recipients: readonly string[],
	actorId: string | null = null,
): NewNotification<'roles.changed'> {
	return {
		actorId,
		data: { roles: ['board'] },
		kind: 'roles.changed',
		now: NOW,
		recipients,
		subject: { id: recipients[0], type: 'user' },
	};
}

/**
 * @param db - The database.
 * @returns Every notification with its delivery.
 */
async function stored(db: Db): Promise<unknown[]> {
	return db
		.select({
			attempts: notificationDeliveries.attempts,
			channel: notificationDeliveries.channel,
			createdAt: notifications.createdAt,
			data: notifications.data,
			dueAt: notifications.dueAt,
			kind: notifications.kind,
			recipientId: notifications.recipientId,
			status: notificationDeliveries.status,
		})
		.from(notifications)
		.innerJoin(notificationDeliveries, eq(notificationDeliveries.notificationId, notifications.id));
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
	const res = await write(current, cookie, ['put', `${API_PATHS.users}/${person.id}/roles`]).send({
		roles: person.roles,
	});
	return res.status;
}

describe('creating notifications', () => {
	let app: TestApp | undefined;

	async function start(): Promise<{ app: TestApp; db: Db }> {
		app = await createTestApp();
		return { app, db: app.get<Db>(DB) };
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
		vi.restoreAllMocks();
	});

	it('creates one notification and one pending delivery per recipient', async () => {
		const { app: current, db } = await start();
		const max = await createUser(current);
		const paula = await createUser(current);
		const ids = await notify(db, rolesChanged([max.id, paula.id, max.id]));
		const rows = await stored(db);

		expect(ids).toHaveLength(2);
		expect(rows).toHaveLength(2);
		expect(rows[0]).toStrictEqual({
			attempts: 0,
			channel: 'email',
			createdAt: NOW,
			data: { roles: ['board'] },
			dueAt: NOW,
			kind: 'roles.changed',
			recipientId: max.id,
			status: 'pending',
		});
	});

	it('keeps a later due date', async () => {
		const { app: current, db } = await start();
		const max = await createUser(current);
		const dueAt = new Date('2027-01-20T10:00:00Z');
		await notify(db, { ...rolesChanged([max.id]), dueAt });

		await expect(stored(db)).resolves.toMatchObject([{ createdAt: NOW, dueAt }]);
	});

	it('skips the acting person', async () => {
		const { app: current, db } = await start();
		const erika = await createUser(current);
		const max = await createUser(current);
		await notify(db, rolesChanged([erika.id, max.id], erika.id));

		await expect(stored(db)).resolves.toMatchObject([{ recipientId: max.id }]);
	});

	it('skips deactivated people', async () => {
		const { app: current, db } = await start();
		const max = await createUser(current, { deactivated: true });

		await expect(notify(db, rolesChanged([max.id]))).resolves.toStrictEqual([]);
		await expect(stored(db)).resolves.toStrictEqual([]);
	});

	it('refuses data that does not match the kind', async () => {
		const { app: current, db } = await start();
		const max = await createUser(current);
		// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- wrong on purpose
		const data = { roles: ['mayor'] } as unknown as NotificationData<'roles.changed'>;

		await expect(notify(db, { ...rolesChanged([max.id]), data })).rejects.toThrow(/roles/u);
		await expect(stored(db)).resolves.toStrictEqual([]);
	});

	it('a role change notifies the person', async () => {
		const { app: current, db } = await start();
		const erika = await signedIn(current, { name: 'Erika Beispiel' });
		const max = await createUser(current, { roles: ['property_management'] });

		await expect(setRoles(current, erika.cookie, { id: max.id, roles: ['board'] })).resolves.toBe(
			204,
		);
		await expect(stored(db)).resolves.toMatchObject([
			{ data: { roles: ['board'] }, kind: 'roles.changed', recipientId: max.id },
		]);
	});

	it("changing one's own roles notifies nobody", async () => {
		const { app: current, db } = await start();
		const erika = await signedIn(current);

		await expect(
			setRoles(current, erika.cookie, { id: erika.id, roles: ['board', 'admin'] }),
		).resolves.toBe(204);
		await expect(stored(db)).resolves.toStrictEqual([]);
	});

	it('a refused role change leaves no notification', async () => {
		const { app: current, db } = await start();
		const erika = await signedIn(current);

		await expect(setRoles(current, erika.cookie, { id: erika.id, roles: ['board'] })).resolves.toBe(
			409,
		);
		await expect(stored(db)).resolves.toStrictEqual([]);
	});

	it('a change without its notification is rolled back', async () => {
		const { app: current, db } = await start();
		const erika = await signedIn(current);
		const max = await createUser(current, { roles: ['property_management'] });
		await asOwner(db, async () =>
			db.execute(sql`revoke insert on notification_deliveries from wegweiser_app`),
		);
		captureLogs();

		await expect(setRoles(current, erika.cookie, { id: max.id, roles: ['board'] })).resolves.toBe(
			500,
		);
		await expect(db.$count(notifications)).resolves.toBe(0);
		await expect(
			db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, max.id)),
		).resolves.toStrictEqual([{ role: 'property_management' }]);
	});
});
