/* oxlint-disable typescript/prefer-readonly-parameter-types -- Drizzle's transaction and conditions are classes */
import { addDays } from '@wegweiser/shared';
import { type SQL, and, asc, inArray, isNotNull, lt, max, or } from 'drizzle-orm';

import type { Db } from '#/db/client';
import { NEXT_ENTRY_REVISION } from '#/db/maintenance-repository';
import {
	maintenanceConfirmations,
	maintenanceDates,
	maintenanceEntries,
	maintenanceFiles,
	maintenanceWeeks,
} from '#/db/schema';

// What the retention rules delete of the maintenance. Dates, weeks, results and notes stay.

/** From the Monday of a week to its Sunday. */
const DAYS_TO_SUNDAY = 6;

/**
 * Locks entries, as every change of an entry does first: a correction of a day, or of a week, either
 * came before and counts, or waits.
 *
 * @param tx - The transaction.
 * @param entries - Which entries.
 * @returns The ids of the locked entries: only what belongs to them may change.
 */
async function lockEntries(tx: Db, entries: SQL | undefined): Promise<string[]> {
	const locked = await tx
		.select({ id: maintenanceEntries.id })
		.from(maintenanceEntries)
		.where(entries)
		// Always in the same order, so that two runs cannot wait for each other.
		.orderBy(asc(maintenanceEntries.id))
		.for('update');
	return locked.map(({ id }: Readonly<{ id: string }>) => id);
}

/**
 * @param tx - The transaction.
 * @param dates - Which dates.
 * @returns The condition that an entry has such a date.
 */
function hasDate(tx: Db, dates: SQL | undefined): SQL {
	const entryIds = tx.select({ id: maintenanceDates.entryId }).from(maintenanceDates).where(dates);
	return inArray(maintenanceEntries.id, entryIds);
}

/**
 * @param tx - The transaction.
 * @param before - A day.
 * @returns The condition that the latest week of a confirmation ended before this day.
 */
function isOldConfirmation(tx: Db, before: string): SQL {
	const old = tx
		.select({ id: maintenanceWeeks.confirmationId })
		.from(maintenanceWeeks)
		.where(isNotNull(maintenanceWeeks.confirmationId))
		.groupBy(maintenanceWeeks.confirmationId)
		.having(lt(max(maintenanceWeeks.week), addDays(before, -DAYS_TO_SUNDAY)));
	return inArray(maintenanceConfirmations.id, old);
}

/**
 * Gives entries a new revision, so that a page still open cannot save what was deleted back.
 *
 * @param tx - The transaction.
 * @param entries - Which entries; they are locked.
 */
async function raiseRevisions(tx: Db, entries: SQL): Promise<void> {
	await tx.update(maintenanceEntries).set({ revision: NEXT_ENTRY_REVISION }).where(entries);
}

/**
 * @param tx - The transaction.
 * @param confirmations - Which confirmations.
 * @returns The condition that an entry has such a confirmation.
 */
function hasConfirmation(tx: Db, confirmations: SQL | undefined): SQL {
	const entryIds = tx
		.select({ id: maintenanceConfirmations.entryId })
		.from(maintenanceConfirmations)
		.where(confirmations);
	return inArray(maintenanceEntries.id, entryIds);
}

/**
 * @param tx - The transaction.
 * @param before - A day.
 * @returns The ids of the locked entries with files that `deleteExpiredMaintenanceFiles` deletes.
 */
async function lockExpired(tx: Db, before: string): Promise<string[]> {
	const ofDates = tx.select({ id: maintenanceFiles.dateId }).from(maintenanceFiles);
	const ofWeeks = tx.select({ id: maintenanceFiles.confirmationId }).from(maintenanceFiles);
	const dates = and(lt(maintenanceDates.doneOn, before), inArray(maintenanceDates.id, ofDates));
	const weeks = and(isOldConfirmation(tx, before), inArray(maintenanceConfirmations.id, ofWeeks));
	// One statement for both, so that the order of the locks holds.
	return lockEntries(tx, or(hasDate(tx, dates), hasConfirmation(tx, weeks)));
}

/**
 * Deletes the files of old executions and of weeks confirmed long ago, unconfirmed ones included: rows
 * only, the files are removed afterwards. The weeks keep their marks, and their entry gets a new
 * revision.
 *
 * @param db - The database.
 * @param before - Only executions done before this day, and confirmations whose latest week ended
 *   before it.
 * @returns The storage keys of the deleted rows.
 */
async function deleteExpiredMaintenanceFiles(db: Db, before: string): Promise<string[]> {
	return db.transaction(async (tx) => {
		const locked = await lockExpired(tx, before);
		// Both are read again under the lock.
		const dates = tx
			.select({ id: maintenanceDates.id })
			.from(maintenanceDates)
			.where(and(lt(maintenanceDates.doneOn, before), inArray(maintenanceDates.entryId, locked)));
		const confirmations = tx
			.select({ id: maintenanceConfirmations.id })
			.from(maintenanceConfirmations)
			.where(and(isOldConfirmation(tx, before), inArray(maintenanceConfirmations.entryId, locked)));
		const rows = await tx
			.delete(maintenanceFiles)
			.where(
				or(
					inArray(maintenanceFiles.dateId, dates),
					inArray(maintenanceFiles.confirmationId, confirmations),
				),
			)
			.returning({ key: maintenanceFiles.storageKey, ofWeeks: maintenanceFiles.confirmationId });
		const cleaned = rows.flatMap(
			({ ofWeeks }: Readonly<{ ofWeeks: string | null }>) => ofWeeks ?? [],
		);
		await raiseRevisions(tx, hasConfirmation(tx, inArray(maintenanceConfirmations.id, cleaned)));
		return rows.map((row: Readonly<{ key: string }>) => row.key);
	});
}

/**
 * Deletes who took part in old executions. Each entry gets a new revision, so that a page still open
 * cannot save the names back.
 *
 * @param db - The database.
 * @param before - Only executions done before this day.
 * @returns How many executions still held names.
 */
async function deleteParticipants(db: Db, before: string): Promise<number> {
	return db.transaction(async (tx) => {
		const isExpired = and(
			lt(maintenanceDates.doneOn, before),
			isNotNull(maintenanceDates.participants),
		);
		const locked = await lockEntries(tx, hasDate(tx, isExpired));
		const cleaned = await tx
			.update(maintenanceDates)
			.set({ participants: null })
			.where(and(isExpired, inArray(maintenanceDates.entryId, locked)))
			.returning({ entryId: maintenanceDates.entryId });
		if (cleaned.length === 0) return 0;
		const entryIds = cleaned.map(({ entryId }: Readonly<{ entryId: string }>) => entryId);
		await raiseRevisions(tx, inArray(maintenanceEntries.id, entryIds));
		return cleaned.length;
	});
}

export { deleteExpiredMaintenanceFiles, deleteParticipants };
