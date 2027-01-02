import { and, asc, eq, isNotNull } from 'drizzle-orm';

import {
	type ListedAttachment,
	type ListedRow,
	listedAttachment,
} from '#/db/attachments-repository';
import type { Db } from '#/db/client';
import { PERSON_COLUMNS } from '#/db/projects-repository';
import { maintenanceDates, maintenanceFiles, users } from '#/db/schema';

/** A file of an execution, as stored. */
interface MaintenanceFileRecord extends Readonly<
	Omit<typeof maintenanceFiles.$inferSelect, 'confirmedAt' | 'createdAt'>
> {
	readonly createdAt: Readonly<Date>;
	/** Null while the upload is not checked. */
	readonly confirmedAt: Readonly<Date> | null;
}

/** A confirmed file with its date and who uploaded it. */
interface ListedMaintenanceFile extends ListedAttachment {
	readonly dateId: string;
}

/** A file that is announced, not yet confirmed. */
type NewMaintenanceFile = Readonly<Omit<MaintenanceFileRecord, 'confirmedAt' | 'id'>>;

/** The data access of the files of the maintenance. Every id must be a UUID. */
interface MaintenanceFilesRepository {
	/** @returns The file, confirmed or not, or `null`. */
	readonly findById: (fileId: string) => Promise<MaintenanceFileRecord | null>;
	/** @returns The confirmed files of all dates of the entry, oldest first. */
	readonly ofEntry: (entryId: string) => Promise<ListedMaintenanceFile[]>;
	/** @returns The new file's id. */
	readonly create: (file: NewMaintenanceFile) => Promise<string>;
	/** @returns Whether the row was there still. */
	readonly confirm: (fileId: string, at: Readonly<Date>) => Promise<boolean>;
	readonly remove: (fileId: string) => Promise<void>;
	/** @returns The storage keys of the removed rows, unconfirmed ones included. */
	readonly removeOfDate: (dateId: string) => Promise<string[]>;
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
			const rows = await db
				.select({
					...PERSON_COLUMNS,
					attachmentId: maintenanceFiles.id,
					createdAt: maintenanceFiles.createdAt,
					// Of the joined date: the column of the file is null for one of confirmed weeks.
					dateId: maintenanceDates.id,
					fileName: maintenanceFiles.name,
					size: maintenanceFiles.size,
				})
				.from(maintenanceFiles)
				.innerJoin(maintenanceDates, eq(maintenanceDates.id, maintenanceFiles.dateId))
				.innerJoin(users, eq(users.id, maintenanceFiles.uploaderId))
				.where(and(eq(maintenanceDates.entryId, entryId), isNotNull(maintenanceFiles.confirmedAt)))
				.orderBy(asc(maintenanceFiles.createdAt), asc(maintenanceFiles.id));
			return rows.map((row: ListedRow & { readonly dateId: string }) =>
				Object.assign(listedAttachment(row), { dateId: row.dateId }),
			);
		},

		async remove(fileId) {
			await db.delete(maintenanceFiles).where(eq(maintenanceFiles.id, fileId));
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

export type { ListedMaintenanceFile, MaintenanceFileRecord };
export { createMaintenanceFilesRepository };
