import { and, eq, gt, inArray, isNotNull, isNull, lt, notExists, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import type { Db } from '#/db/client';
import { maintenanceFiles, taskAttachments, taskEvents, tasks } from '#/db/schema';

// What the retention rules delete of attachments: rows only. The files are removed afterwards. What
// counts for every stored file covers the files of the maintenance too.

/** A row, by the key of its file. */
type KeyRow = Readonly<{ key: string }>;

const TASK_KEY = { key: taskAttachments.storageKey };
const MAINTENANCE_KEY = { key: maintenanceFiles.storageKey };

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
		.returning(TASK_KEY);
	return rows.map((row: KeyRow) => row.key);
}

/**
 * Deletes the abandoned uploads of tasks and of the maintenance. One statement per table, so an
 * upload that is confirmed at the same time keeps its row: the database checks the condition again
 * on a row that changed meanwhile.
 *
 * @param db - The database.
 * @param before - Only uploads announced before this time and never confirmed.
 * @returns The storage keys of the deleted rows.
 */
async function deleteAbandonedUploads(db: Db, before: Readonly<Date>): Promise<string[]> {
	const time = new Date(before);
	// Together: when the second fails, the keys of the first are not lost with its rows.
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's transaction, a class
	return db.transaction(async (tx) => {
		const ofTasks = await tx
			.delete(taskAttachments)
			.where(and(isNull(taskAttachments.confirmedAt), lt(taskAttachments.createdAt, time)))
			.returning(TASK_KEY);
		const ofMaintenance = await tx
			.delete(maintenanceFiles)
			.where(and(isNull(maintenanceFiles.confirmedAt), lt(maintenanceFiles.createdAt, time)))
			.returning(MAINTENANCE_KEY);
		return [...ofTasks, ...ofMaintenance].map((row: KeyRow) => row.key);
	});
}

/**
 * The cleanup of the storage removes every file that is missing here, so each table with files
 * belongs in it.
 *
 * @param db - The database.
 * @returns The storage keys of all rows of every table with files, unconfirmed ones included.
 */
async function storedFileKeys(db: Db): Promise<Set<string>> {
	const ofTasks = await db.select(TASK_KEY).from(taskAttachments);
	const ofMaintenance = await db.select(MAINTENANCE_KEY).from(maintenanceFiles);
	return new Set([...ofTasks, ...ofMaintenance].map((row: KeyRow) => row.key));
}

export { deleteAbandonedUploads, deleteExpiredAttachments, storedFileKeys };
