/* oxlint-disable typescript/prefer-readonly-parameter-types -- Drizzle's transaction is a class */
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { CreateAttachmentRequest, UploadTicket } from '@wegweiser/shared';

import { CLOCK, type Clock } from '#/common/clock';
import { DB, type Db } from '#/db/client';
import {
	type MaintenanceFileRecord,
	type NewMaintenanceFile,
	createMaintenanceFilesRepository,
} from '#/db/maintenance-files-repository';
import type { DateRecord } from '#/db/maintenance-repository';
import {
	type EntryChange,
	notFound,
	requireState,
	withLockedConfirmation,
	withLockedDate,
} from '#/maintenance/maintenance-change';
import { removeFiles } from '#/storage/attachment-files';
import { FILE_STORAGE, type FileStorage } from '#/storage/file-storage';
import {
	type Download,
	type StoredSize,
	announcedFile,
	hasArrived,
	openFile,
	requireStorage,
	requireUploader,
	uploadFailed,
	uploadTicket,
} from '#/storage/upload-protocol';

/** A file that is about to change, with its entry under the lock. */
interface FileChange extends EntryChange {
	/** The date it belongs to; null for a file of confirmed weeks. */
	readonly date: DateRecord | null;
	readonly file: MaintenanceFileRecord;
}

/**
 * The files of executions and of confirmed weeks, by the protocol of the attachments (`upload-protocol.ts`). The routes
 * check `maintenance.manage`. Every change locks the entry, as all changes of the maintenance do,
 * but neither needs nor raises its revision: an upload takes time, and the entry may change
 * meanwhile.
 *
 * Only a date that was done and a confirmation of weeks have files. They are added under the lock;
 * reopening the date removes them, and so does taking back the last week of the confirmation. An entry
 * with such a date or week cannot be deleted, so one that can be deleted never has any.
 */
@Injectable()
export class MaintenanceFilesService {
	private readonly logger = new Logger(MaintenanceFilesService.name);

	// oxlint-disable-next-line max-params -- Nest injects them, nobody calls it
	public constructor(
		@Inject(DB) private readonly db: Db,
		@Inject(CLOCK) private readonly clock: Clock,
		@Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
	) {}

	/**
	 * Announces a file of an execution.
	 *
	 * @param actorId - Who adds it.
	 * @param dateId - The date that was done.
	 * @param request - The file's name, size and declared type.
	 * @returns The new file's id, and where and how to send it.
	 * @throws {ApiCodeException} 400 `invalid_request` for a type that is not allowed, 404 `not_found`,
	 *   409 `maintenance_date_closed` for a date that was not done, 503 `storage_off` without a storage.
	 */
	// oxlint-disable-next-line max-params -- who, where and what
	public async create(
		actorId: string,
		dateId: string,
		request: Readonly<CreateAttachmentRequest>,
	): Promise<UploadTicket> {
		const file = this.announced(actorId, request);
		const { id, storage } = await withLockedDate(this.db, dateId, async ({ date, tx }) => {
			requireState(date, ['done']);
			return this.store(tx, { ...file, confirmationId: null, dateId });
		});
		return uploadTicket(storage, { ...file, id });
	}

	/**
	 * Announces a file of weeks that were confirmed in one step.
	 *
	 * @param actorId - Who adds it.
	 * @param confirmationId - The confirmation.
	 * @param request - The file's name, size and declared type.
	 * @returns The new file's id, and where and how to send it.
	 * @throws {ApiCodeException} 400 `invalid_request` for a type that is not allowed, 404 `not_found`,
	 *   503 `storage_off` without a storage.
	 */
	// oxlint-disable-next-line max-params -- who, where and what
	public async createOfWeeks(
		actorId: string,
		confirmationId: string,
		request: Readonly<CreateAttachmentRequest>,
	): Promise<UploadTicket> {
		const file = this.announced(actorId, request);
		const { id, storage } = await withLockedConfirmation(this.db, confirmationId, async ({ tx }) =>
			this.store(tx, { ...file, confirmationId, dateId: null }),
		);
		return uploadTicket(storage, { ...file, id });
	}

	/**
	 * Checks that the announced file arrived, and shows it from now on. A confirmed one stays as it is.
	 * The storage is asked before the transaction, so that the entry does not stay locked meanwhile.
	 *
	 * @param actorId - Who announced it.
	 * @param fileId - The file.
	 * @throws {ApiCodeException} 404 `not_found`, 403 `forbidden` for another person's upload, 400
	 *   `upload_failed` when the stored size is not the announced one; file and row are gone then.
	 */
	public async confirm(actorId: string, fileId: string): Promise<void> {
		const announced = await this.require(fileId);
		requireUploader(actorId, announced);
		if (announced.confirmedAt !== null) return;
		const stored = await requireStorage(this.storage).stat(announced.storageKey);
		const refused = await this.change(fileId, async (change) => this.settle(change, stored));
		if (refused === null) return;
		// Thrown after the commit, which would otherwise keep the row.
		await removeFiles(this.storage, [refused], this.logger);
		throw uploadFailed();
	}

	/**
	 * @param fileId - The file.
	 * @returns It with what the answer says about it.
	 * @throws {ApiCodeException} 404 `not_found` also for a file that is not confirmed or not in the
	 *   storage.
	 */
	public async download(fileId: string): Promise<Download> {
		return openFile(this.storage, await this.require(fileId));
	}

	/**
	 * Deletes a file. The history records it; an upload that was never confirmed leaves no entry.
	 *
	 * @param actorId - Who deletes it.
	 * @param fileId - The file.
	 * @throws {ApiCodeException} 404 `not_found`.
	 */
	public async delete(actorId: string, fileId: string): Promise<void> {
		const key = await this.change(fileId, async (change) => {
			const { file, tx } = change;
			await createMaintenanceFilesRepository(tx).remove(fileId);
			if (file.confirmedAt !== null) await this.record(change, actorId, 'file_removed');
			return file.storageKey;
		});
		await removeFiles(this.storage, [key], this.logger);
	}

	/**
	 * @param actorId - Who adds a file.
	 * @param request - The file's name, size and declared type.
	 * @returns What is stored of it, besides what it belongs to.
	 * @throws {ApiCodeException} 400 `invalid_request` for a type that is not allowed.
	 */
	private announced(
		actorId: string,
		request: Readonly<CreateAttachmentRequest>,
	): Omit<NewMaintenanceFile, 'confirmationId' | 'dateId'> {
		return { ...announcedFile(request), createdAt: this.clock.now(), uploaderId: actorId };
	}

	/**
	 * @param tx - The transaction, with the entry locked.
	 * @param file - The announced file.
	 * @returns Its id and the storage it goes to.
	 * @throws {ApiCodeException} 503 `storage_off` without a storage.
	 */
	private async store(
		tx: Db,
		file: NewMaintenanceFile,
	): Promise<{ id: string; storage: FileStorage }> {
		const storage = requireStorage(this.storage);
		return { id: await createMaintenanceFilesRepository(tx).create(file), storage };
	}

	/**
	 * @param fileId - The file.
	 * @returns The file, confirmed or not.
	 * @throws {ApiCodeException} 404 `not_found`.
	 */
	private async require(fileId: string): Promise<MaintenanceFileRecord> {
		const file = await createMaintenanceFilesRepository(this.db).findById(fileId);
		if (file === null) throw notFound();
		return file;
	}

	/**
	 * @param fileId - The file.
	 * @param fn - The change, with the entry locked.
	 * @returns What `fn` returns, after the commit.
	 * @throws {ApiCodeException} 404 `not_found`.
	 */
	private async change<T>(fileId: string, fn: (change: FileChange) => Promise<T>): Promise<T> {
		const { confirmationId, dateId } = await this.require(fileId);
		const run = async (change: EntryChange, date: DateRecord | null): Promise<T> => {
			// Again under the lock: it may have changed since, or be gone.
			const file = await createMaintenanceFilesRepository(change.tx).findById(fileId);
			if (file === null) throw notFound();
			return fn({ ...change, date, file });
		};
		if (dateId !== null) {
			return withLockedDate(this.db, dateId, async (change) => run(change, change.date));
		}
		// The table's check: a file without a date has a confirmation.
		if (confirmationId === null) throw notFound();
		return withLockedConfirmation(this.db, confirmationId, async (change) => run(change, null));
	}

	/**
	 * Shows the file and records it when the stored size is the announced one, else removes its row.
	 *
	 * @param change - The change of the file.
	 * @param stored - What the storage holds under its key.
	 * @returns The storage key of a refused file, whose row is gone; null for a confirmed one.
	 */
	private async settle(change: FileChange, stored: StoredSize): Promise<string | null> {
		const { file, tx } = change;
		if (file.confirmedAt !== null) return null;
		const repository = createMaintenanceFilesRepository(tx);
		if (!hasArrived(file, stored)) {
			await repository.remove(file.id);
			return file.storageKey;
		}
		// The daily cleanup of uploads locks no entry: it may have removed the row since it was read.
		if (!(await repository.confirm(file.id, this.clock.now()))) throw notFound();
		// Only the uploader confirms.
		await this.record(change, file.uploaderId, 'file_added');
		return null;
	}

	/**
	 * @param change - The change of the file.
	 * @param actorId - Who.
	 * @param kind - What happened. The event holds the file's id, never its name.
	 */
	// oxlint-disable-next-line max-params -- where, who and what
	private async record(
		change: FileChange,
		actorId: string,
		kind: 'file_added' | 'file_removed',
	): Promise<void> {
		const { date, entry, file, repository } = change;
		await repository.recordEvent({
			actorId,
			data: { due: date?.due, file: file.id },
			dateId: date?.id,
			entryId: entry.id,
			kind,
			occurredAt: this.clock.now(),
		});
	}
}
