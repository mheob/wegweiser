import type { NotificationMode } from '@wegweiser/shared';
import { eq } from 'drizzle-orm';

import { DB, type Db } from '#/db/client';
import { notify, setNotificationMode } from '#/db/notifications';
import { notificationDeliveries, notifications } from '#/db/schema';
import type { TestApp } from '#test/test-app';
import { type CreateUserOptions, createUser } from '#test/users';

/** A notification that waits, as an earlier request left it. */
export interface WaitingNotification {
	readonly recipientId: string;
	readonly createdAt: Readonly<Date>;
	readonly dueAt?: Readonly<Date>;
	/** Attempts that failed before. */
	readonly attempts?: number;
}

/** A delivery as the tests compare it. */
export interface StoredDelivery {
	readonly attempts: number;
	readonly recipientId: string;
	readonly status: string;
}

/**
 * Creates Max Muster with a notification mode.
 *
 * @param app - The app under test.
 * @param mode - The mode.
 * @param options - What differs from an active member of the board.
 * @returns His id.
 */
export async function createMax(
	app: TestApp,
	mode: NotificationMode,
	options: CreateUserOptions = {},
): Promise<string> {
	const { id } = await createUser(app, {
		email: 'max@example.org',
		name: 'Max Muster',
		...options,
	});
	await setNotificationMode(app.get<Db>(DB), id, mode);
	return id;
}

/**
 * Adds a notification about changed roles that is still pending.
 *
 * @param app - The app under test.
 * @param waiting - The notification.
 */
export async function addWaiting(app: TestApp, waiting: WaitingNotification): Promise<void> {
	const { attempts = 0, createdAt, dueAt = createdAt, recipientId } = waiting;
	const db = app.get<Db>(DB);
	const [notificationId] = await notify(db, {
		actorId: null,
		data: { roles: ['board'] },
		dueAt,
		kind: 'roles.changed',
		now: createdAt,
		recipients: [recipientId],
		subject: { id: recipientId, type: 'user' },
	});
	await db
		.update(notificationDeliveries)
		.set({ attempts })
		.where(eq(notificationDeliveries.notificationId, notificationId));
}

/**
 * @param app - The app under test.
 * @returns Every delivery, oldest notification first.
 */
export async function storedDeliveries(app: TestApp): Promise<StoredDelivery[]> {
	return app
		.get<Db>(DB)
		.select({
			attempts: notificationDeliveries.attempts,
			recipientId: notifications.recipientId,
			status: notificationDeliveries.status,
		})
		.from(notificationDeliveries)
		.innerJoin(notifications, eq(notifications.id, notificationDeliveries.notificationId))
		.orderBy(notifications.createdAt, notifications.id);
}
