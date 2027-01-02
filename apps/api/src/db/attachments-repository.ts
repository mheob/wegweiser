import type { PersonRef } from '@wegweiser/shared';
import { and, asc, count, eq, inArray, isNotNull } from 'drizzle-orm';

import type { Db } from '#/db/client';
import { PERSON_COLUMNS, type PersonRow, personRef } from '#/db/projects-repository';
import { taskAttachments, users } from '#/db/schema';

/** An attachment as stored. */
interface AttachmentRecord extends Readonly<
	Omit<typeof taskAttachments.$inferSelect, 'confirmedAt' | 'createdAt'>
> {
	readonly createdAt: Readonly<Date>;
	/** Null while the upload is not checked. */
	readonly confirmedAt: Readonly<Date> | null;
}

/** A confirmed file with who uploaded it. */
interface ListedAttachment {
	readonly id: string;
	readonly name: string;
	readonly size: number;
	readonly createdAt: Readonly<Date>;
	readonly uploader: PersonRef;
}

/** A file that is announced, not yet confirmed. */
type NewAttachment = Readonly<Omit<AttachmentRecord, 'confirmedAt' | 'id'>>;

/** The data access of attachments. Lists, names and counts hold confirmed files only. */
interface AttachmentsRepository {
	/** @returns The attachment, confirmed or not, or `null`. The id must be a UUID. */
	readonly findById: (attachmentId: string) => Promise<AttachmentRecord | null>;
	/** @returns The task's files, oldest first. */
	readonly ofTask: (taskId: string) => Promise<ListedAttachment[]>;
	/** @returns How many files each of these tasks has; a task without any is left out. */
	readonly countByTask: (taskIds: readonly string[]) => Promise<Map<string, number>>;
	/** @returns The names of those of these files that still exist, by id. */
	readonly names: (attachmentIds: readonly string[]) => Promise<Map<string, string>>;
	/** @returns The storage keys of every file of these tasks, unconfirmed ones included. */
	readonly keysOfTasks: (taskIds: readonly string[]) => Promise<string[]>;
	/** @returns The new attachment's id. */
	readonly create: (attachment: NewAttachment) => Promise<string>;
	/** @returns Whether the row was there still. */
	readonly confirm: (attachmentId: string, at: Readonly<Date>) => Promise<boolean>;
	readonly remove: (attachmentId: string) => Promise<void>;
}

/** A confirmed file as a query selects it, with who uploaded it. */
interface ListedRow extends PersonRow {
	readonly attachmentId: string;
	readonly createdAt: Readonly<Date>;
	readonly fileName: string;
	readonly size: number;
}

/**
 * @param row - A file with who uploaded it.
 * @returns The file.
 */
function listedAttachment(row: ListedRow): ListedAttachment {
	return {
		createdAt: row.createdAt,
		id: row.attachmentId,
		name: row.fileName,
		size: row.size,
		uploader: personRef(row),
	};
}

/**
 * @param db - The database, or a transaction.
 * @param taskId - The task.
 * @returns Its confirmed files, oldest first.
 */
async function listAttachments(db: Db, taskId: string): Promise<ListedAttachment[]> {
	const rows = await db
		.select({
			...PERSON_COLUMNS,
			attachmentId: taskAttachments.id,
			createdAt: taskAttachments.createdAt,
			fileName: taskAttachments.name,
			size: taskAttachments.size,
		})
		.from(taskAttachments)
		.innerJoin(users, eq(users.id, taskAttachments.uploaderId))
		.where(and(eq(taskAttachments.taskId, taskId), isNotNull(taskAttachments.confirmedAt)))
		.orderBy(asc(taskAttachments.createdAt), asc(taskAttachments.id));
	return rows.map((row: ListedRow) => listedAttachment(row));
}

/**
 * Creates the repository on a database, or on a transaction of the caller.
 *
 * @param db - The database.
 * @returns The repository.
 */
function createAttachmentsRepository(db: Db): AttachmentsRepository {
	return {
		async confirm(attachmentId, at) {
			const updated = await db
				.update(taskAttachments)
				.set({ confirmedAt: at })
				.where(eq(taskAttachments.id, attachmentId))
				.returning({ id: taskAttachments.id });
			return updated.length > 0;
		},

		async countByTask(taskIds) {
			const rows = await db
				.select({ files: count(), taskId: taskAttachments.taskId })
				.from(taskAttachments)
				.where(
					and(
						inArray(taskAttachments.taskId, [...taskIds]),
						isNotNull(taskAttachments.confirmedAt),
					),
				)
				.groupBy(taskAttachments.taskId);
			return new Map(
				rows.map((row: Readonly<{ files: number; taskId: string }>) => [row.taskId, row.files]),
			);
		},

		async create(attachment) {
			const [{ id }] = await db
				.insert(taskAttachments)
				.values(attachment)
				.returning({ id: taskAttachments.id });
			return id;
		},

		async findById(attachmentId) {
			const rows = await db
				.select()
				.from(taskAttachments)
				.where(eq(taskAttachments.id, attachmentId));
			return rows.at(0) ?? null;
		},

		async keysOfTasks(taskIds) {
			const rows = await db
				.select({ key: taskAttachments.storageKey })
				.from(taskAttachments)
				.where(inArray(taskAttachments.taskId, [...taskIds]));
			return rows.map((row: Readonly<{ key: string }>) => row.key);
		},

		async names(attachmentIds) {
			const rows = await db
				.select({ id: taskAttachments.id, name: taskAttachments.name })
				.from(taskAttachments)
				.where(
					and(
						inArray(taskAttachments.id, [...attachmentIds]),
						isNotNull(taskAttachments.confirmedAt),
					),
				);
			return new Map(rows.map((row: Readonly<{ id: string; name: string }>) => [row.id, row.name]));
		},

		async ofTask(taskId) {
			return listAttachments(db, taskId);
		},

		async remove(attachmentId) {
			await db.delete(taskAttachments).where(eq(taskAttachments.id, attachmentId));
		},
	};
}

export type { AttachmentRecord, AttachmentsRepository, ListedAttachment, ListedRow };
export { createAttachmentsRepository, listedAttachment };
