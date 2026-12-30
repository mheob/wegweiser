/* oxlint-disable typescript/prefer-readonly-parameter-types -- Drizzle's transaction is a class */
import type { Readable } from 'node:stream';

import { randomUUID } from 'node:crypto';

import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { attachmentType, type CreateAttachmentRequest, type UploadTicket } from '@wegweiser/shared';

import type { Principal } from '#/auth/principal';
import { ApiCodeException } from '#/common/api-error';
import { CLOCK, type Clock } from '#/common/clock';
import { type AttachmentRecord, createAttachmentsRepository } from '#/db/attachments-repository';
import { DB, type Db } from '#/db/client';
import { createProjectsRepository } from '#/db/projects-repository';
import { createTasksRepository, type TaskRecord } from '#/db/tasks-repository';
import { ProjectAccess } from '#/projects/project-access';
import { FILE_STORAGE, type FileStorage, UPLOAD_VALIDITY_MS } from '#/storage/file-storage';
import { removeFiles } from '#/tasks/attachment-files';

/**
 * @returns The answer for what does not exist, and for what the person must not learn of.
 */
function notFound(): ApiCodeException {
	return new ApiCodeException(HttpStatus.NOT_FOUND, 'not_found');
}

/** What the storage says about a file, or null without one. */
type StoredSize = Awaited<ReturnType<FileStorage['stat']>>;

/**
 * @param principal - The signed-in person.
 * @param attachment - An attachment.
 * @throws {ApiCodeException} 403 `forbidden` when someone else announced it.
 */
function requireUploader(principal: Principal, attachment: AttachmentRecord): void {
	if (attachment.uploaderId !== principal.userId) {
		throw new ApiCodeException(HttpStatus.FORBIDDEN, 'forbidden');
	}
}

/** A file as it is sent to someone. */
interface Download {
	readonly name: string;
	readonly contentType: string;
	/** In bytes. */
	readonly size: number;
	readonly stream: Readable;
}

/** An attachment that is about to change, with its task. */
interface Found {
	readonly attachment: AttachmentRecord;
	readonly task: TaskRecord;
}

/**
 * @param tx - The transaction of the change.
 * @param actorId - Who.
 * @param found - The file and its task.
 * @param found.attachment - The file.
 * @param found.task - Its task.
 * @param kind - What happened. The entry holds the file's id, never its name.
 */
// oxlint-disable-next-line max-params -- where, who, which file and what happened to it
async function record(
	tx: Db,
	actorId: string,
	{ attachment, task }: Found,
	kind: 'attachmentAdded' | 'attachmentRemoved',
): Promise<void> {
	await createTasksRepository(tx).recordEvent({
		actorId,
		data: { attachment: attachment.id },
		kind,
		projectId: task.projectId,
		taskId: task.id,
	});
}

/**
 * The files of tasks. Adding and deleting needs the level `write`, downloading `read`. A file is
 * announced, sent to the storage and confirmed; before that it is neither shown nor served. Every
 * change locks the project row first, as changes of tasks do.
 */
@Injectable()
export class AttachmentsService {
	private readonly logger = new Logger(AttachmentsService.name);

	// oxlint-disable-next-line max-params -- Nest injects them, nobody calls it
	public constructor(
		@Inject(DB) private readonly db: Db,
		@Inject(CLOCK) private readonly clock: Clock,
		@Inject(ProjectAccess) private readonly access: ProjectAccess,
		@Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
	) {}

	/**
	 * Announces a file.
	 *
	 * @param principal - Someone with `write`.
	 * @param taskId - The task or sub-task.
	 * @param file - Its name, size and declared type.
	 * @returns The new attachment's id, and where and how to send the file.
	 * @throws {ApiCodeException} 400 `invalid_request` for a type that is not allowed, 503
	 *   `storage_off` without a storage.
	 */
	// oxlint-disable-next-line max-params -- who, where and what
	public async create(
		principal: Principal,
		taskId: string,
		file: Readonly<CreateAttachmentRequest>,
	): Promise<UploadTicket> {
		const type = attachmentType(file.name, file.type);
		if (type === null) throw new ApiCodeException(HttpStatus.BAD_REQUEST, 'invalid_request');
		const key = `attachments/${randomUUID()}.${type.extension}`;
		const now = this.clock.now();
		const { id, storage } = await this.db.transaction(async (tx) => {
			const task = await this.lockedTask(tx, principal, taskId);
			// After the rights: who may not write does not learn how the app is set up.
			const configured = this.requireStorage();
			const created = await createAttachmentsRepository(tx).create({
				contentType: type.contentType,
				createdAt: now,
				name: file.name,
				size: file.size,
				storageKey: key,
				taskId: task.id,
				uploaderId: principal.userId,
			});
			return { id: created, storage: configured };
		});
		// Outside the transaction: a storage may ask its service. A row without a file is removed by
		// the daily job.
		const upload = await storage.uploadTarget({
			contentType: type.contentType,
			key,
			size: file.size,
			userId: principal.userId,
			validUntil: new Date(now.getTime() + UPLOAD_VALIDITY_MS),
		});
		return { id, upload };
	}

	/**
	 * Checks that the announced file arrived, and shows it from now on. A confirmed one stays as it
	 * is.
	 *
	 * The storage is asked between two checks, outside the transaction: it may be a service on the
	 * network, and the project must not stay locked, nor a connection held, while it answers.
	 *
	 * @param principal - Who announced it, still with `write`.
	 * @param attachmentId - The attachment.
	 * @throws {ApiCodeException} 403 `forbidden` for another person's upload, 400 `upload_failed`
	 *   when the stored size is not the announced one; file and row are gone then.
	 */
	public async confirm(principal: Principal, attachmentId: string): Promise<void> {
		const announced = await this.uploadedBy(principal, attachmentId);
		if (announced.confirmedAt !== null) return;
		const stored = await this.requireStorage().stat(announced.storageKey);
		const refused = await this.db.transaction(async (tx) => {
			// Again, after the lock: all of it may have changed while the storage answered.
			const found = await this.lockedAttachment(tx, principal, attachmentId);
			requireUploader(principal, found.attachment);
			if (found.attachment.confirmedAt !== null) return null;
			return this.apply(tx, found, stored);
		});
		if (refused === null) return;
		// Thrown after the commit, which would otherwise keep the row.
		await removeFiles(this.storage, [refused], this.logger);
		throw new ApiCodeException(HttpStatus.BAD_REQUEST, 'upload_failed');
	}

	/**
	 * The checks of `confirm` before it asks the storage, without a lock.
	 *
	 * @param principal - The signed-in person.
	 * @param attachmentId - The attachment.
	 * @returns The attachment.
	 * @throws {ApiCodeException} As `ProjectAccess.require`, 404 for an unknown attachment and 403
	 *   for another person's.
	 */
	private async uploadedBy(principal: Principal, attachmentId: string): Promise<AttachmentRecord> {
		const attachment = await createAttachmentsRepository(this.db).findById(attachmentId);
		if (attachment === null) throw notFound();
		const task = await createTasksRepository(this.db).findById(attachment.taskId);
		if (task === null) throw notFound();
		await this.access.require(principal, task.projectId, 'write', { write: true });
		requireUploader(principal, attachment);
		return attachment;
	}

	/**
	 * Shows the file and records it when the stored size is the announced one, else removes its row.
	 *
	 * @param tx - The transaction of the change.
	 * @param found - The unconfirmed file of the uploader and its task.
	 * @param stored - What the storage holds under its key.
	 * @returns The storage key of a refused file, whose row is gone; null for a confirmed one.
	 */
	private async apply(tx: Db, found: Found, stored: StoredSize): Promise<string | null> {
		const { attachment } = found;
		const repository = createAttachmentsRepository(tx);
		if (stored?.size !== attachment.size) {
			await repository.remove(attachment.id);
			return attachment.storageKey;
		}
		// The daily cleanup takes no project lock: it may have removed an old upload since it was read.
		if (!(await repository.confirm(attachment.id, this.clock.now()))) throw notFound();
		// Only the uploader confirms.
		await record(tx, attachment.uploaderId, found, 'attachmentAdded');
		return null;
	}

	/**
	 * @param principal - Someone with `read`; an archived project is readable.
	 * @param attachmentId - The attachment.
	 * @returns The file with what the answer says about it.
	 * @throws {ApiCodeException} 404 `not_found` also for a file that is not confirmed or not in the
	 *   storage.
	 */
	public async download(principal: Principal, attachmentId: string): Promise<Download> {
		const attachment = await createAttachmentsRepository(this.db).findById(attachmentId);
		if (attachment === null) throw notFound();
		const task = await createTasksRepository(this.db).findById(attachment.taskId);
		if (task === null) throw notFound();
		await this.access.require(principal, task.projectId, 'read');
		if (attachment.confirmedAt === null) throw notFound();
		const stream = (await this.storage?.read(attachment.storageKey)) ?? null;
		if (stream === null) throw notFound();
		const { contentType, name, size } = attachment;
		return { contentType, name, size, stream };
	}

	/**
	 * Deletes a file. The task's history records it; an upload that was never confirmed leaves no
	 * entry.
	 *
	 * @param principal - Someone with `write`.
	 * @param attachmentId - The attachment.
	 */
	public async delete(principal: Principal, attachmentId: string): Promise<void> {
		const key = await this.db.transaction(async (tx) => {
			const found = await this.lockedAttachment(tx, principal, attachmentId);
			await createAttachmentsRepository(tx).remove(attachmentId);
			if (found.attachment.confirmedAt !== null) {
				await record(tx, principal.userId, found, 'attachmentRemoved');
			}
			return found.attachment.storageKey;
		});
		await removeFiles(this.storage, [key], this.logger);
	}

	/**
	 * @returns The storage.
	 * @throws {ApiCodeException} 503 `storage_off` without one.
	 */
	private requireStorage(): FileStorage {
		if (this.storage === null) {
			throw new ApiCodeException(HttpStatus.SERVICE_UNAVAILABLE, 'storage_off');
		}
		return this.storage;
	}

	/**
	 * @param tx - The transaction of the change.
	 * @param principal - The signed-in person.
	 * @param taskId - The task.
	 * @returns The task, with the project locked and writable.
	 * @throws {ApiCodeException} As `ProjectAccess.require`, and 404 for an unknown task.
	 */
	private async lockedTask(tx: Db, principal: Principal, taskId: string): Promise<TaskRecord> {
		const repository = createTasksRepository(tx);
		const found = await repository.findById(taskId);
		if (found === null) throw notFound();
		await createProjectsRepository(tx).lock(found.projectId);
		const options = { tx, write: true };
		await this.access.require(principal, found.projectId, 'write', options);
		// Read after the lock: another change may have deleted the task meanwhile.
		const task = await repository.findById(taskId);
		if (task === null) throw notFound();
		return task;
	}

	/**
	 * @param tx - The transaction of the change.
	 * @param principal - The signed-in person.
	 * @param attachmentId - The attachment.
	 * @returns The attachment with its task, the project locked and writable.
	 * @throws {ApiCodeException} As `lockedTask`, and 404 for an unknown attachment.
	 */
	private async lockedAttachment(
		tx: Db,
		principal: Principal,
		attachmentId: string,
	): Promise<Found> {
		const repository = createAttachmentsRepository(tx);
		const found = await repository.findById(attachmentId);
		if (found === null) throw notFound();
		const task = await this.lockedTask(tx, principal, found.taskId);
		// Read after the lock: another change may have deleted the attachment meanwhile.
		const attachment = await repository.findById(attachmentId);
		if (attachment === null) throw notFound();
		return { attachment, task };
	}
}
