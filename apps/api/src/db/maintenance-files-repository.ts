import { and, asc, eq, inArray, isNotNull, or } from 'drizzle-orm';

import {
	type ListedAttachment,
	type ListedRow,
	listedAttachment,
} from '#/db/attachments-repository';
import type { Db } from '#/db/client';
import { PERSON_COLUMNS } from '#/db/projects-repository';
import { maintenanceConfirmations, maintenanceDates, maintenanceFiles, users } from '#/db/schema';

/** A file of an execution or of confirmed weeks, as stored. */
interface MaintenanceFileRecord extends Readonly<
	Omit<typeof maintenanceFiles.$inferSelect, 'confirmedAt' | 'createdAt'>
> {
	readonly createdAt: Readonly<Date>;
	/** Null while the upload is not checked. */
	readonly confirmedAt: Readonly<Date> | null;
}

/** A confirmed file with what it belongs to and who uploaded it. */
interface ListedMaintenanceFile extends ListedAttachment {
	/** The id of its date or of its confirmation. */
	readonly ownerId: string | null;
}

/** A file that is announced, not yet confirmed. */
type NewMaintenanceFile = Readonly<Omit<MaintenanceFileRecord, 'confirmedAt' | 'id'>>;

/** The data access of the files of the maintenance. Every id must be a UUID. */
interface MaintenanceFilesRepository {
	/** @returns The file, confirmed or not, or `null`. */
	readonly findById: (fileId: string) => Promise<MaintenanceFileRecord | null>;
	/** @returns The confirmed files of all dates and confirmations of the entry, oldest first. */
	readonly ofEntry: (entryId: string) => Promise<ListedMaintenanceFile[]>;
	/** @returns The new file's id. */
	readonly create: (file: NewMaintenanceFile) => Promise<string>;
	/** @returns Whether the row was there still. */
	readonly confirm: (fileId: string, at: Readonly<Date>) => Promise<boolean>;
	readonly remove: (fileId: string) => Promise<void>;
	/** @returns The storage keys of the removed rows, unconfirmed ones included. */
	readonly removeOfDate: (dateId: string) => Promise<string[]>;
	/** @returns The storage keys of the removed rows, unconfirmed ones included. */
	readonly removeOfConfirmations: (confirmationIds: readonly string[]) => Promise<string[]>;
}

/**
 * Creates the repository on a database, or on a transaction of the caller.
 *
 * @param db - The database.
 * @returns The repository.
 */
function createMaintenanceFilesRepository(db: Db): MaintenanceFilesRepository {
	return {
		async confirm(fileId, at) {
			const updated = await db
				.update(maintenanceFiles)
				.set({ confirmedAt: at })
				.where(eq(maintenanceFiles.id, fileId))
				.returning({ id: maintenanceFiles.id });
			return updated.length > 0;
		},

		async create(file) {
			const [{ id }] = await db
				.insert(maintenanceFiles)
				.values(file)
				.returning({ id: maintenanceFiles.id });
			return id;
		},

		async findById(fileId) {
			const rows = await db.select().from(maintenanceFiles).where(eq(maintenanceFiles.id, fileId));
			return rows.at(0) ?? null;
		},

		async ofEntry(entryId) {
			const ofEntry = or(
				eq(maintenanceDates.entryId, entryId),
				eq(maintenanceConfirmations.entryId, entryId),
			);
			const rows = await db
				.select({
					...PERSON_COLUMNS,
					attachmentId: maintenanceFiles.id,
					confirmationId: maintenanceFiles.confirmationId,
					createdAt: maintenanceFiles.createdAt,
					dateId: maintenanceFiles.dateId,
					fileName: maintenanceFiles.name,
					size: maintenanceFiles.size,
				})
				.from(maintenanceFiles)
				.leftJoin(maintenanceDates, eq(maintenanceDates.id, maintenanceFiles.dateId))
				.leftJoin(
					maintenanceConfirmations,
					eq(maintenanceConfirmations.id, maintenanceFiles.confirmationId),
				)
				.innerJoin(users, eq(users.id, maintenanceFiles.uploaderId))
				.where(and(ofEntry, isNotNull(maintenanceFiles.confirmedAt)))
				.orderBy(asc(maintenanceFiles.createdAt), asc(maintenanceFiles.id));
			return rows.map(
				(
					row: ListedRow & {
						readonly confirmationId: string | null;
						readonly dateId: string | null;
					},
				) => Object.assign(listedAttachment(row), { ownerId: row.dateId ?? row.confirmationId }),
			);
		},

		async remove(fileId) {
			await db.delete(maintenanceFiles).where(eq(maintenanceFiles.id, fileId));
		},

		async removeOfConfirmations(confirmationIds) {
			const rows = await db
				.delete(maintenanceFiles)
				.where(inArray(maintenanceFiles.confirmationId, [...confirmationIds]))
				.returning({ key: maintenanceFiles.storageKey });
			return rows.map((row: Readonly<{ key: string }>) => row.key);
		},

		async removeOfDate(dateId) {
			const rows = await db
				.delete(maintenanceFiles)
				.where(eq(maintenanceFiles.dateId, dateId))
				.returning({ key: maintenanceFiles.storageKey });
			return rows.map((row: Readonly<{ key: string }>) => row.key);
		},
	};
}

export type { ListedMaintenanceFile, MaintenanceFileRecord, NewMaintenanceFile };
export { createMaintenanceFilesRepository };
