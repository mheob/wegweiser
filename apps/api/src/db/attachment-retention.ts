import { and, eq, gt, inArray, isNotNull, isNull, lt, notExists, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import type { Db } from '#/db/client';
import { taskAttachments, taskEvents, tasks } from '#/db/schema';

// What the retention rules delete of attachments: rows only. The files are removed afterwards.

/** A row that is gone, by the key of its file. */
type Deleted = Readonly<{ key: string }>;

const DELETED = { key: taskAttachments.storageKey };

/**
 * Deletes the files of long completed tasks, unconfirmed ones included. A sub-task counts from its
 * own completion, or from its parent's if it was never ticked off: one that was reopened after the
 * parent's completion does not (its clock is stopped). Without either date it stays.
 *
 * @param db - The database.
 * @param before - Only tasks completed before this time.
 * @returns The storage keys of the deleted rows.
 */
async function deleteExpiredAttachments(db: Db, before: Readonly<Date>): Promise<string[]> {
	const parent = alias(tasks, 'parent');
	const completedAt = sql`coalesce(${tasks.completedAt}, ${parent.completedAt})`;
	const reopenedSince = db
		.select({ id: taskEvents.id })
		.from(taskEvents)
		.where(
			and(
				eq(taskEvents.taskId, tasks.id),
				eq(taskEvents.kind, 'reopened'),
				gt(taskEvents.occurredAt, parent.completedAt),
			),
		);
	// A reopening matters only without an own completion: ticked off again, the own date counts.
	const isRunning = or(isNotNull(tasks.completedAt), notExists(reopenedSince));
	const expired = db
		.select({ id: tasks.id })
		.from(tasks)
		.leftJoin(parent, sql`${parent.id} = ${tasks.parentId}`)
		.where(and(sql`${completedAt} < ${before.toISOString()}::timestamptz`, isRunning));
	const rows = await db
		.delete(taskAttachments)
		.where(inArray(taskAttachments.taskId, expired))
		.returning(DELETED);
	return rows.map((row: Deleted) => row.key);
}

/**
 * One statement, so an upload that is confirmed at the same time keeps its row: the database checks
 * the condition again on a row that changed meanwhile.
 *
 * @param db - The database.
 * @param before - Only uploads announced before this time and never confirmed.
 * @returns The storage keys of the deleted rows.
 */
async function deleteAbandonedUploads(db: Db, before: Readonly<Date>): Promise<string[]> {
	const isOld = lt(taskAttachments.createdAt, new Date(before));
	const rows = await db
		.delete(taskAttachments)
		.where(and(isNull(taskAttachments.confirmedAt), isOld))
		.returning(DELETED);
	return rows.map((row: Deleted) => row.key);
}

/**
 * @param db - The database.
 * @returns The storage keys of all rows, unconfirmed ones included.
 */
async function attachmentKeys(db: Db): Promise<Set<string>> {
	const rows = await db.select(DELETED).from(taskAttachments);
	return new Set(rows.map((row: Deleted) => row.key));
}

export { attachmentKeys, deleteAbandonedUploads, deleteExpiredAttachments };
