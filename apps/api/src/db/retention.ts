import { and, asc, eq, isNull, lt, notExists, sql } from 'drizzle-orm';

import type { Db } from '#/db/client';
import {
	invitations,
	jobRuns,
	notificationDeliveries,
	notificationDigests,
	notifications,
	sessions,
	users,
	verifications,
} from '#/db/schema';

// What the retention rules delete. Each function deletes in one transaction and returns how many
// rows it deleted.

/**
 * Deletes notifications without a pending delivery; their deliveries go with them.
 *
 * @param db - The database.
 * @param before - Only notifications created before this time.
 * @returns The number of notifications.
 */
export async function deleteNotifications(db: Db, before: Readonly<Date>): Promise<number> {
	const isOld = lt(notifications.createdAt, new Date(before));
	const pending = db
		.select({ id: notificationDeliveries.id })
		.from(notificationDeliveries)
		.where(
			and(
				eq(notificationDeliveries.notificationId, notifications.id),
				eq(notificationDeliveries.status, 'pending'),
			),
		);
	const rows = await db
		.delete(notifications)
		.where(and(isOld, notExists(pending)))
		.returning({ id: notifications.id });
	return rows.length;
}

/**
 * @param db - The database.
 * @param before - Only digest claims created before this time.
 * @returns The number of claims.
 */
export async function deleteDigestClaims(db: Db, before: Readonly<Date>): Promise<number> {
	const rows = await db
		.delete(notificationDigests)
		.where(lt(notificationDigests.createdAt, new Date(before)))
		.returning({ userId: notificationDigests.userId });
	return rows.length;
}

/**
 * @param db - The database.
 * @param before - Only links that were used, were revoked or expired before this time.
 * @returns The number of links.
 */
export async function deleteInvitations(db: Db, before: Readonly<Date>): Promise<number> {
	// Postgres' `least` leaves nulls out.
	const endedAt = sql`least(${invitations.usedAt}, ${invitations.revokedAt}, ${invitations.expiresAt})`;
	const rows = await db
		.delete(invitations)
		.where(sql`${endedAt} < ${before.toISOString()}::timestamptz`)
		.returning({ id: invitations.id });
	return rows.length;
}

/**
 * @param db - The database.
 * @param before - Only sessions and verifications that expired before this time.
 * @returns The number of both.
 */
export async function deleteExpiredSignInData(db: Db, before: Readonly<Date>): Promise<number> {
	const time = new Date(before);
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's transaction, a class
	return db.transaction(async (tx) => {
		const ended = await tx
			.delete(sessions)
			.where(lt(sessions.expiresAt, time))
			.returning({ id: sessions.id });
		const unused = await tx
			.delete(verifications)
			.where(lt(verifications.expiresAt, time))
			.returning({ id: verifications.id });
		return ended.length + unused.length;
	});
}

/**
 * Leases stay: there is one row per job.
 *
 * @param db - The database.
 * @param before - Only runs that started before this time.
 * @returns The number of runs.
 */
export async function deleteJobRuns(db: Db, before: Readonly<Date>): Promise<number> {
	const rows = await db
		.delete(jobRuns)
		.where(lt(jobRuns.startedAt, new Date(before)))
		.returning({ id: jobRuns.id });
	return rows.length;
}

/**
 * @param db - The database.
 * @param before - Only people deactivated before this time.
 * @param limit - The most people.
 * @returns The ids of deactivated people who are not anonymized, the longest deactivated first.
 */
export async function peopleToAnonymize(
	db: Db,
	before: Readonly<Date>,
	limit: number,
): Promise<string[]> {
	const isOver = lt(users.deactivatedAt, new Date(before));
	const rows = await db
		.select({ id: users.id })
		.from(users)
		.where(and(isOver, isNull(users.anonymizedAt)))
		.orderBy(asc(users.deactivatedAt))
		.limit(limit);
	return rows.map((row: Readonly<{ id: string }>) => row.id);
}
