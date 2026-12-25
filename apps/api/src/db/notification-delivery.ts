import { DEFAULT_NOTIFICATION_MODE, type Locale, type NotificationMode } from '@wegweiser/shared';
import { type SQL, and, asc, eq, inArray, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm';

import type { Db } from '#/db/client';
import {
	ANY_CATEGORY,
	notificationDeliveries,
	notificationDigests,
	notificationSettings,
	notifications,
	users,
} from '#/db/schema';

/** After this many failed attempts, a delivery is given up. */
const MAX_DELIVERY_ATTEMPTS = 5;

// What people chose, or the default for those who never did.
const mode = sql<NotificationMode>`coalesce(${notificationSettings.mode}, ${DEFAULT_NOTIFICATION_MODE})`;

const isPending = eq(notificationDeliveries.status, 'pending');

/** A pending e-mail delivery with its notification and the recipient as they are now. */
interface PendingDelivery {
	readonly id: string;
	readonly kind: (typeof notifications.$inferSelect)['kind'];
	readonly data: unknown;
	readonly dueAt: Readonly<Date>;
	readonly mode: NotificationMode;
	readonly recipientId: string;
	readonly name: string;
	readonly email: string;
	readonly locale: Locale;
	readonly deactivatedAt: Readonly<Date> | null;
}

/** @returns The join from a notification to its recipient's setting. */
function settingOfRecipient(): SQL | undefined {
	return and(
		eq(notificationSettings.userId, notifications.recipientId),
		eq(notificationSettings.channel, 'email'),
		eq(notificationSettings.category, ANY_CATEGORY),
	);
}

/**
 * @param db - The database.
 * @param filter - Which of the pending deliveries.
 * @param limit - The most deliveries.
 * @returns The deliveries, oldest notification first.
 */
async function loadPending(
	db: Db,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's SQL, a class
	filter: SQL | undefined,
	limit?: number,
): Promise<PendingDelivery[]> {
	const query = db
		.select({
			data: notifications.data,
			deactivatedAt: users.deactivatedAt,
			dueAt: notifications.dueAt,
			email: users.email,
			id: notificationDeliveries.id,
			kind: notifications.kind,
			locale: users.locale,
			mode,
			name: users.name,
			recipientId: notifications.recipientId,
		})
		.from(notificationDeliveries)
		.innerJoin(notifications, eq(notifications.id, notificationDeliveries.notificationId))
		.innerJoin(users, eq(users.id, notifications.recipientId))
		.leftJoin(notificationSettings, settingOfRecipient())
		.where(and(isPending, eq(notificationDeliveries.channel, 'email'), filter))
		.orderBy(asc(notifications.createdAt), asc(notifications.id));
	return limit === undefined ? query : query.limit(limit);
}

/**
 * @param db - The database.
 * @param ids - The notifications.
 * @returns Their pending deliveries.
 */
async function pendingOf(db: Db, ids: readonly string[]): Promise<PendingDelivery[]> {
	return ids.length === 0 ? [] : loadPending(db, inArray(notifications.id, [...ids]));
}

/**
 * The deliveries a retry handles: due, old enough that no request still works on them, and for
 * people who hear at once or, as they are now, must not hear at all.
 *
 * @param db - The database.
 * @param options - Which deliveries.
 * @param options.all - Every mode, because no mail goes out at all.
 * @param options.createdBefore - Only older notifications.
 * @param options.limit - The most deliveries.
 * @param options.now - The time.
 * @returns The deliveries.
 */
async function pendingForRetry(
	db: Db,
	options: {
		readonly all: boolean;
		readonly createdBefore: Readonly<Date>;
		readonly limit: number;
		readonly now: Readonly<Date>;
	},
): Promise<PendingDelivery[]> {
	const { all, createdBefore, limit, now } = options;
	const wanted = or(sql`${mode} <> 'daily'`, isNotNull(users.deactivatedAt));
	const isDue = lte(notifications.dueAt, new Date(now));
	const isOldEnough = lte(notifications.createdAt, new Date(createdBefore));
	return loadPending(db, and(isDue, isOldEnough, all ? undefined : wanted), limit);
}

/**
 * @param before - The end of what the digest covers.
 * @returns The filter of the pending deliveries that belong in it.
 */
function isInDigest(before: Readonly<Date>): SQL | undefined {
	const isDue = lt(notifications.dueAt, new Date(before));
	return and(isDue, sql`${mode} = 'daily'`, isNull(users.deactivatedAt));
}

/**
 * @param db - The database.
 * @param before - The end of what the digest covers.
 * @param limit - The most people.
 * @returns The people a digest waits for.
 */
async function digestRecipients(db: Db, before: Readonly<Date>, limit: number): Promise<string[]> {
	const rows = await db
		.selectDistinct({ id: notifications.recipientId })
		.from(notificationDeliveries)
		.innerJoin(notifications, eq(notifications.id, notificationDeliveries.notificationId))
		.innerJoin(users, eq(users.id, notifications.recipientId))
		.leftJoin(notificationSettings, settingOfRecipient())
		.where(and(isPending, eq(notificationDeliveries.channel, 'email'), isInDigest(before)))
		.limit(limit);
	return rows.map((row: Readonly<{ id: string }>) => row.id);
}

/**
 * @param db - The database.
 * @param userId - The person.
 * @param before - The end of what the digest covers.
 * @returns The deliveries of the person's digest.
 */
async function pendingForDigest(
	db: Db,
	userId: string,
	before: Readonly<Date>,
): Promise<PendingDelivery[]> {
	return loadPending(db, and(eq(notifications.recipientId, userId), isInDigest(before)));
}

/**
 * Claims a person's digest of a day, so that two runs never send two.
 *
 * @param db - The database.
 * @param userId - The person.
 * @param localDate - The day in Berlin, `yyyy-MM-dd`.
 * @returns Whether this run may send it.
 */
async function claimDigest(db: Db, userId: string, localDate: string): Promise<boolean> {
	const rows = await db
		.insert(notificationDigests)
		.values({ localDate, userId })
		.onConflictDoNothing()
		.returning({ userId: notificationDigests.userId });
	return rows.length > 0;
}

/**
 * Gives a claim back after a failed digest, so that a later run of the day can try again.
 *
 * @param db - The database.
 * @param userId - The person.
 * @param localDate - The day in Berlin.
 */
async function releaseDigest(db: Db, userId: string, localDate: string): Promise<void> {
	await db
		.delete(notificationDigests)
		.where(
			and(eq(notificationDigests.userId, userId), eq(notificationDigests.localDate, localDate)),
		);
}

/**
 * Marks deliveries that must not go out.
 *
 * @param db - The database.
 * @param ids - The deliveries.
 */
async function markSkipped(db: Db, ids: readonly string[]): Promise<void> {
	if (ids.length === 0) return;
	await db
		.update(notificationDeliveries)
		.set({ status: 'skipped' })
		.where(and(isPending, inArray(notificationDeliveries.id, [...ids])));
}

/**
 * Records an attempt to send.
 *
 * @param db - The database.
 * @param ids - The deliveries of the mail.
 * @param attempt - The attempt.
 * @param attempt.at - When.
 * @param attempt.sent - Whether the mail went out. After `MAX_DELIVERY_ATTEMPTS` failures, the
 *   deliveries are `failed`.
 */
async function recordAttempt(
	db: Db,
	ids: readonly string[],
	attempt: { readonly at: Readonly<Date>; readonly sent: boolean },
): Promise<void> {
	const at = new Date(attempt.at);
	const attempts = sql`${notificationDeliveries.attempts} + 1`;
	const status = attempt.sent
		? sql`'sent'`
		: sql`case when ${attempts} >= ${MAX_DELIVERY_ATTEMPTS} then 'failed' else 'pending' end`;
	await db
		.update(notificationDeliveries)
		.set({ attempts, lastAttemptAt: at, sentAt: attempt.sent ? at : null, status })
		.where(and(isPending, inArray(notificationDeliveries.id, [...ids])));
}

export type { PendingDelivery };
export {
	claimDigest,
	digestRecipients,
	markSkipped,
	MAX_DELIVERY_ATTEMPTS,
	pendingForDigest,
	pendingForRetry,
	pendingOf,
	recordAttempt,
	releaseDigest,
};
