/* oxlint-disable typescript/prefer-readonly-parameter-types -- storages, streams and dates */
import type { Readable } from 'node:stream';

import { randomUUID } from 'node:crypto';

import { HttpStatus } from '@nestjs/common';
import { type CreateAttachmentRequest, type UploadTicket, attachmentType } from '@wegweiser/shared';

import { ApiCodeException } from '#/common/api-error';
import { type FileStorage, UPLOAD_VALIDITY_MS } from '#/storage/file-storage';

// What the files of tasks and of the maintenance share. A file is announced, sent to the storage and
// confirmed; before that it is neither shown nor served.

/** What is stored of a file, whatever it belongs to. */
interface FileRecord {
	readonly id: string;
	readonly name: string;
	readonly contentType: string;
	/** In bytes. */
	readonly size: number;
	readonly storageKey: string;
	readonly uploaderId: string;
	readonly createdAt: Readonly<Date>;
	/** Null while the upload is not checked. */
	readonly confirmedAt: Readonly<Date> | null;
}

/** A file as it is sent to someone. */
interface Download extends Pick<FileRecord, 'contentType' | 'name' | 'size'> {
	readonly stream: Readable;
}

/** What the storage says about a file, or null without one. */
type StoredSize = Awaited<ReturnType<FileStorage['stat']>>;

/**
 * @param file - The name, size and declared type a person announced.
 * @returns What is stored of it, with a new storage key.
 * @throws {ApiCodeException} 400 `invalid_request` for a type that is not allowed.
 */
function announcedFile(
	file: Readonly<CreateAttachmentRequest>,
): Pick<FileRecord, 'contentType' | 'name' | 'size' | 'storageKey'> {
	const type = attachmentType(file.name, file.type);
	if (type === null) throw new ApiCodeException(HttpStatus.BAD_REQUEST, 'invalid_request');
	return {
		contentType: type.contentType,
		name: file.name,
		size: file.size,
		storageKey: `attachments/${randomUUID()}.${type.extension}`,
	};
}

/**
 * @param storage - The storage, or null without one.
 * @returns The storage.
 * @throws {ApiCodeException} 503 `storage_off` without one.
 */
function requireStorage(storage: FileStorage | null): FileStorage {
	if (storage === null) {
		throw new ApiCodeException(HttpStatus.SERVICE_UNAVAILABLE, 'storage_off');
	}
	return storage;
}

/**
 * Only after the commit of the row: a storage may ask its service. A row without a file is removed
 * by the daily job.
 *
 * @param storage - The storage.
 * @param file - The announced file.
 * @returns Its id, and where and how to send it.
 */
async function uploadTicket(
	storage: FileStorage,
	file: Omit<FileRecord, 'confirmedAt' | 'name'>,
): Promise<UploadTicket> {
	const upload = await storage.uploadTarget({
		contentType: file.contentType,
		key: file.storageKey,
		size: file.size,
		userId: file.uploaderId,
		validUntil: new Date(file.createdAt.getTime() + UPLOAD_VALIDITY_MS),
	});
	return { id: file.id, upload };
}

/**
 * @param userId - The signed-in person.
 * @param file - A file.
 * @throws {ApiCodeException} 403 `forbidden` when someone else announced it.
 */
function requireUploader(userId: string, file: Pick<FileRecord, 'uploaderId'>): void {
	if (file.uploaderId !== userId) throw new ApiCodeException(HttpStatus.FORBIDDEN, 'forbidden');
}

/**
 * @param file - An announced file.
 * @param stored - What the storage holds under its key.
 * @returns Whether that is the announced file: a storage may take fewer bytes.
 */
function hasArrived(file: Pick<FileRecord, 'size'>, stored: StoredSize): boolean {
	return stored?.size === file.size;
}

/** @returns The answer to a confirmation when something else arrived than announced. */
function uploadFailed(): ApiCodeException {
	return new ApiCodeException(HttpStatus.BAD_REQUEST, 'upload_failed');
}

/**
 * @param storage - The storage, or null without one.
 * @param file - A file the person may read.
 * @returns It with what the answer says about it.
 * @throws {ApiCodeException} 404 `not_found` for a file that is not confirmed or not in the storage.
 */
async function openFile(storage: FileStorage | null, file: FileRecord): Promise<Download> {
	const { confirmedAt, contentType, name, size, storageKey } = file;
	const stream = confirmedAt === null ? null : ((await storage?.read(storageKey)) ?? null);
	if (stream === null) throw new ApiCodeException(HttpStatus.NOT_FOUND, 'not_found');
	return { contentType, name, size, stream };
}

export type { Download, StoredSize };
export {
	announcedFile,
	hasArrived,
	openFile,
	requireStorage,
	requireUploader,
	uploadFailed,
	uploadTicket,
};
