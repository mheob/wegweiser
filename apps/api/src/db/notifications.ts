import { DEFAULT_NOTIFICATION_MODE, type NotificationMode } from '@wegweiser/shared';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';

import type { Db } from '#/db/client';
import {
	ANY_CATEGORY,
	notificationDeliveries,
	notificationSettings,
	notifications,
	users,
} from '#/db/schema';
import {
	NOTIFICATION_KINDS,
	type NotificationData,
	type NotificationKind,
} from '#/notifications/notification-kinds';

/**
 * @param tx - The transaction of the change.
 * @param input - The change and whom to tell.
 * @param input.actorId - Who acted.
 * @param input.recipients - Whom to tell.
 * @returns The people who get a notification, each once: not the acting person, nobody deactivated.
 */
async function recipientsOf(
	tx: Db,
	input: { readonly actorId: string | null; readonly recipients: readonly string[] },
): Promise<string[]> {
	const wanted = new Set(input.recipients);
	if (input.actorId !== null) wanted.delete(input.actorId);
	if (wanted.size === 0) return [];
	const active = await tx
		.select({ id: users.id })
		.from(users)
		.where(and(inArray(users.id, [...wanted]), isNull(users.deactivatedAt)));
	return active.map((user: Readonly<{ id: string }>) => user.id);
}

/** A change that people hear about. */
export interface NewNotification<K extends NotificationKind> {
	/** Who acted, or `null` when the app itself did. They get no notification. */
	readonly actorId: string | null;
	readonly recipients: readonly string[];
	readonly kind: K;
	readonly subject: { readonly type: string; readonly id: string };
	readonly data: NotificationData<K>;
	/** The time of the app's `CLOCK`. */
	readonly now: Readonly<Date>;
	/** Not sent before this time. Default: `now`. */
	readonly dueAt?: Readonly<Date>;
}

/**
 * @param db - The database.
 * @param userId - The person.
 * @returns How the person hears about changes by e-mail.
 */
export async function getNotificationMode(db: Db, userId: string): Promise<NotificationMode> {
	const rows = await db
		.select({ mode: notificationSettings.mode })
		.from(notificationSettings)
		.where(
			and(
				eq(notificationSettings.userId, userId),
				eq(notificationSettings.channel, 'email'),
				eq(notificationSettings.category, ANY_CATEGORY),
			),
		);
	return rows.at(0)?.mode ?? DEFAULT_NOTIFICATION_MODE;
}

/**
 * Stores how the person hears about changes by e-mail.
 *
 * @param db - The database.
 * @param userId - The person.
 * @param mode - The mode.
 */
export async function setNotificationMode(
	db: Db,
	userId: string,
	mode: NotificationMode,
): Promise<void> {
	await db
		.insert(notificationSettings)
		.values({ category: ANY_CATEGORY, channel: 'email', mode, userId })
		.onConflictDoUpdate({
			set: { mode, updatedAt: sql`now()` },
			target: [
				notificationSettings.userId,
				notificationSettings.channel,
				notificationSettings.category,
			],
		});
}

/**
 * Tells people about a change: one notification with one pending e-mail delivery per person. Called
 * with the transaction of the change. The acting person and deactivated people get none.
 *
 * @param tx - The transaction of the change.
 * @param input - The change and whom to tell.
 * @returns The ids of the notifications, for `NotificationDispatcher.sendNow` after the commit.
 * @throws {Error} For data that does not match the kind.
 */
export async function notify<K extends NotificationKind>(
	tx: Db,
	input: NewNotification<K>,
): Promise<string[]> {
	const { actorId, dueAt = input.now, kind, now, subject } = input;
	const notification = {
		actorId,
		createdAt: new Date(now),
		data: NOTIFICATION_KINDS[kind].dataSchema.parse(input.data),
		dueAt: new Date(dueAt),
		kind,
		subjectId: subject.id,
		subjectType: subject.type,
	};
	const recipients = await recipientsOf(tx, input);
	if (recipients.length === 0) return [];
	const values = [];
	for (const recipientId of recipients) values.push({ ...notification, recipientId });
	const rows = await tx.insert(notifications).values(values).returning({ id: notifications.id });
	const ids = rows.map((row: Readonly<{ id: string }>) => row.id);
	await tx
		.insert(notificationDeliveries)
		.values(ids.map((notificationId) => ({ channel: 'email' as const, notificationId })));
	return ids;
}
