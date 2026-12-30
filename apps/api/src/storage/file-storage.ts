import type { Readable } from 'node:stream';

import { attachmentType, MAX_ATTACHMENT_BYTES } from '@wegweiser/shared';

/** How long an upload address is good for. */
const UPLOAD_VALIDITY_MS = 3_600_000;

const STORAGE_KEY =
	/^attachments\/[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}\.[a-z]+$/u;

/**
 * @param key - The key to check.
 * @returns Whether it is a storage key.
 */
function isStorageKey(key: string): boolean {
	// `attachmentType` decides about the extension, as for the name of an upload.
	return STORAGE_KEY.test(key) && attachmentType(key, '') !== null;
}

/**
 * A key is `attachments/<uuid>.<extension from the allow list>`. Nothing else reaches a storage, so
 * no key can leave its folder.
 *
 * @param key - The key to check.
 * @throws {Error} When it is not such a key.
 */
function assertStorageKey(key: string): void {
	if (!isStorageKey(key)) throw new Error('Invalid storage key');
}

/**
 * @param size - The size of an upload, in bytes.
 * @throws {Error} When no file may have it.
 */
function assertUploadSize(size: number): void {
	if (!Number.isInteger(size) || size < 1 || size > MAX_ATTACHMENT_BYTES) {
		throw new Error('Invalid upload size');
	}
}

/** A file that is about to be uploaded. */
interface UploadFile {
	readonly key: string;
	/** In bytes. A storage refuses more; fewer may only show in `stat`. */
	readonly size: number;
	readonly contentType: string;
	readonly validUntil: Date;
	/** Who sends it. Only the disk storage can check it when the bytes arrive. */
	readonly userId: string;
}

/** Where and how the browser sends the file. */
interface UploadTarget {
	readonly url: string;
	readonly headers: Record<string, string>;
}

interface StoredFile {
	readonly key: string;
	readonly storedAt: Date;
}

/** A page of the stored files; `cursor` is set while there are more. */
interface FilePage {
	readonly files: readonly StoredFile[];
	readonly cursor?: string;
}

/**
 * Where the files of the app live. Every method throws for a key that `assertStorageKey` refuses,
 * and `list` answers no other.
 */
interface FileStorage {
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a date in the file, a list of keys
	uploadTarget: (file: UploadFile) => Promise<UploadTarget>;
	stat: (key: string) => Promise<{ size: number } | null>;
	read: (key: string) => Promise<Readable | null>;
	/** Missing keys are fine. */
	remove: (keys: readonly string[]) => Promise<void>;
	list: (cursor?: string) => Promise<FilePage>;
}

/** Injection token for the app's `FileStorage`, or `null` when none is configured. */
const FILE_STORAGE = Symbol('FILE_STORAGE');

export type { FilePage, FileStorage, StoredFile, UploadFile, UploadTarget };
export { FILE_STORAGE, UPLOAD_VALIDITY_MS, assertStorageKey, assertUploadSize, isStorageKey };
