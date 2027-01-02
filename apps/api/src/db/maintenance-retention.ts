/* oxlint-disable typescript/prefer-readonly-parameter-types -- Drizzle's transaction and conditions are classes */
import { type SQL, and, asc, inArray, isNotNull, lt } from 'drizzle-orm';

import type { Db } from '#/db/client';
import { NEXT_ENTRY_REVISION } from '#/db/maintenance-repository';
import { maintenanceDates, maintenanceEntries, maintenanceFiles } from '#/db/schema';

// What the retention rules delete of the maintenance. Dates, results and notes stay.

/**
 * Locks the entries of some dates, as every change of an entry does first: a correction of the day
 * either came before and counts, or waits.
 *
 * @param tx - The transaction.
 * @param dates - Which dates.
 * @returns The ids of the locked entries: only their dates may change.
 */
async function lockEntriesOf(tx: Db, dates: SQL | undefined): Promise<string[]> {
	const entryIds = tx.select({ id: maintenanceDates.entryId }).from(maintenanceDates).where(dates);
	const locked = await tx
		.select({ id: maintenanceEntries.id })
		.from(maintenanceEntries)
		.where(inArray(maintenanceEntries.id, entryIds))
		// Always in the same order, so that two runs cannot wait for each other.
		.orderBy(asc(maintenanceEntries.id))
		.for('update');
	return locked.map(({ id }: Readonly<{ id: string }>) => id);
}

/**
 * Deletes the files of old executions, unconfirmed ones included: rows only, the files are removed
 * afterwards.
 *
 * @param db - The database.
 * @param before - Only executions done before this day.
 * @returns The storage keys of the deleted rows.
 */
async function deleteExpiredMaintenanceFiles(db: Db, before: string): Promise<string[]> {
	return db.transaction(async (tx) => {
		const withFiles = tx.select({ id: maintenanceFiles.dateId }).from(maintenanceFiles);
		const isOld = lt(maintenanceDates.doneOn, before);
		const locked = await lockEntriesOf(tx, and(isOld, inArray(maintenanceDates.id, withFiles)));
		const expired = tx
			.select({ id: maintenanceDates.id })
			.from(maintenanceDates)
			.where(and(isOld, inArray(maintenanceDates.entryId, locked)));
		const rows = await tx
			.delete(maintenanceFiles)
			.where(inArray(maintenanceFiles.dateId, expired))
			.returning({ key: maintenanceFiles.storageKey });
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
		const locked = await lockEntriesOf(tx, isExpired);
		const cleaned = await tx
			.update(maintenanceDates)
			.set({ participants: null })
			.where(and(isExpired, inArray(maintenanceDates.entryId, locked)))
			.returning({ entryId: maintenanceDates.entryId });
		if (cleaned.length === 0) return 0;
		const entryIds = cleaned.map(({ entryId }: Readonly<{ entryId: string }>) => entryId);
		await tx
			.update(maintenanceEntries)
			.set({ revision: NEXT_ENTRY_REVISION })
			.where(inArray(maintenanceEntries.id, entryIds));
		return cleaned.length;
	});
}

export { deleteExpiredMaintenanceFiles, deleteParticipants };
