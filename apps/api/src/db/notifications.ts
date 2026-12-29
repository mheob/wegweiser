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
 * @param tx - The database, or a transaction.
 * @param userIds - People, with repeats.
 * @returns Those of them who are not deactivated.
 */
async function activeAmong(tx: Db, userIds: readonly string[]): Promise<Set<string>> {
	if (userIds.length === 0) return new Set();
	const wanted = [...new Set(userIds)];
	const active = await tx
		.select({ id: users.id })
		.from(users)
		.where(and(inArray(users.id, wanted), isNull(users.deactivatedAt)));
	return new Set(active.map((user: Readonly<{ id: string }>) => user.id));
}

/**
 * @param inputs - The changes and whom to tell.
 * @param active - Who of them is not deactivated.
 * @returns The notifications to store, one per change and person, never for the acting one.
 * @throws {Error} For data that does not match its kind.
 */
function rowsOf<K extends NotificationKind>(
	inputs: readonly NewNotification<K>[],
	active: ReadonlySet<string>,
): (typeof notifications.$inferInsert)[] {
	const values = [];
	for (const input of inputs) {
		const { actorId, dueAt = input.now, kind, now, recipients, subject } = input;
		const notification = {
			actorId,
			createdAt: new Date(now),
			data: NOTIFICATION_KINDS[kind].dataSchema.parse(input.data),
			dueAt: new Date(dueAt),
			kind,
			subjectId: subject.id,
			subjectType: subject.type,
		};
		for (const recipientId of new Set(recipients)) {
			if (recipientId !== actorId && active.has(recipientId)) {
				values.push({ ...notification, recipientId });
			}
		}
	}
	return values;
}

/** Whom a change is told to. */
interface Addressed {
	readonly recipients: readonly string[];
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
 * `notify` for several changes, with three queries however many there are.
 *
 * @param tx - The transaction of the changes.
 * @param inputs - The changes and whom to tell.
 * @returns The ids of the notifications.
 * @throws {Error} For data that does not match its kind.
 */
export async function notifyAll<K extends NotificationKind>(
	tx: Db,
	inputs: readonly NewNotification<K>[],
): Promise<string[]> {
	const active = await activeAmong(
		tx,
		inputs.flatMap(({ recipients }: Addressed) => recipients),
	);
	const values = rowsOf(inputs, active);
	if (values.length === 0) return [];
	const rows = await tx.insert(notifications).values(values).returning({ id: notifications.id });
	const ids = rows.map((row: Readonly<{ id: string }>) => row.id);
	await tx
		.insert(notificationDeliveries)
		.values(ids.map((notificationId) => ({ channel: 'email' as const, notificationId })));
	return ids;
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
	return notifyAll(tx, [input]);
}

/**
 * @param db - The database.
 * @param taskIds - Tasks.
 * @param due - A due date, `yyyy-MM-dd`.
 * @returns Who has had a reminder of which of these tasks for this date.
 */
export async function remindersOf(
	db: Db,
	taskIds: readonly string[],
	due: string,
): Promise<{ taskId: string; recipientId: string }[]> {
	return db
		.select({ recipientId: notifications.recipientId, taskId: notifications.subjectId })
		.from(notifications)
		.where(
			and(
				eq(notifications.kind, 'task.due'),
				inArray(notifications.subjectId, [...taskIds]),
				sql`${notifications.data} ->> 'due' = ${due}`,
			),
		);
}
