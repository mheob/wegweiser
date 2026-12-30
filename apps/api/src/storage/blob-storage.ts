/* oxlint-disable typescript/prefer-readonly-parameter-types -- dates, and what the SDK answers */
import type { ReadableStream } from 'node:stream/web';

import { Readable } from 'node:stream';

import {
	BlobNotFoundError,
	del,
	get,
	head,
	issueSignedToken,
	list,
	presignUrl,
} from '@vercel/blob';

import type { BlobStoreConfig } from '#/config';
import { BlobStoreTimeoutError } from '#/storage/blob-store-timeout-error';
import {
	type FilePage,
	type FileStorage,
	type UploadFile,
	type UploadTarget,
	assertStorageKey,
	assertUploadSize,
	isStorageKey,
} from '#/storage/file-storage';

const PREFIX = 'attachments/';
// How long the store may take to answer. The SDK has no limit of its own, and it repeats most failing
// requests ten times, for more than a quarter of an hour. People wait here.
const TIMEOUT_MS = 10_000;

/** What a request to the store carries: who asks, and when it is given up. */
type RequestOptions = BlobStoreConfig & { readonly abortSignal: AbortSignal };

/**
 * The storage in a private Vercel Blob store, for production. The only code that knows the SDK.
 *
 * The browser uploads to an address of `vercel.com/api/blob/` that is signed for one key, type,
 * largest size and time, and for no person: until it expires, whoever holds it can use it whenever
 * the key has no file, so also after the file was deleted. How the store answers (tried on
 * 2026-12-30):
 *
 * - The type comes from the header `x-content-type`; `Content-Type` is ignored.
 * - 403 for another type, more bytes, another key or an expired address, 400 for a key that has a
 *   file. Nothing is stored then.
 * - Fewer bytes than signed are stored. Whoever confirms an upload has to compare the size.
 *
 * With the id of a store, the SDK signs in with the OIDC token that Vercel gives the function. If it
 * finds none, it takes `BLOB_READ_WRITE_TOKEN` from the environment without a word, and with it the
 * store of that token. So `readConfig` refuses the two variables together.
 */
export class BlobStorage implements FileStorage {
	/** @param store - The store, and how to sign in to it. */
	public constructor(private readonly store: BlobStoreConfig) {}

	public async uploadTarget(file: UploadFile): Promise<UploadTarget> {
		const { contentType, key, size, validUntil } = file;
		assertStorageKey(key);
		assertUploadSize(size);
		const limits = {
			allowedContentTypes: [contentType],
			maximumSizeInBytes: size,
			pathname: key,
			validUntil: validUntil.getTime(),
		};
		const signed = await this.ask(async (options) =>
			issueSignedToken({ ...options, ...limits, operations: ['put'] }),
		);
		const { presignedUrl } = await presignUrl(signed, {
			...limits,
			access: 'private',
			addRandomSuffix: false,
			allowOverwrite: false,
			operation: 'put',
		});
		return { headers: { 'x-content-type': contentType }, url: presignedUrl };
	}

	public async stat(key: string): Promise<{ size: number } | null> {
		assertStorageKey(key);
		try {
			const { size } = await this.ask(async (options) => head(key, options));
			return { size };
		} catch (error) {
			if (error instanceof BlobNotFoundError) return null;
			throw error;
		}
	}

	public async read(key: string): Promise<Readable | null> {
		assertStorageKey(key);
		const found = await this.ask(async (options) =>
			get(key, { ...options, access: 'private', useCache: false }),
		);
		if (!found?.stream) return null;
		// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the SDK names the browser's type for the same class
		return Readable.fromWeb(found.stream as ReadableStream);
	}

	public async remove(keys: readonly string[]): Promise<void> {
		// All keys first: one that is refused removes nothing.
		for (const key of keys) assertStorageKey(key);
		if (keys.length > 0) await this.ask(async (options) => del([...keys], options));
	}

	public async list(cursor?: string): Promise<FilePage> {
		const page = await this.ask(async (options) => list({ ...options, cursor, prefix: PREFIX }));
		return {
			files: page.blobs
				// A stray file is not ours, and `remove` would refuse it.
				.filter(({ pathname }) => isStorageKey(pathname))
				.map(({ pathname, uploadedAt }) => ({ key: pathname, storedAt: uploadedAt })),
			...(page.hasMore ? { cursor: page.cursor } : {}),
		};
	}

	/**
	 * Sends a request, and gives it up when the store does not answer in time. The limit ends with the
	 * answer: the signal would also cut the body of a download, which may take minutes.
	 *
	 * @param send - Calls the SDK with these options.
	 * @returns The answer.
	 * @throws {BlobStoreTimeoutError} When the time is over.
	 */
	private async ask<Answer>(send: (options: RequestOptions) => Promise<Answer>): Promise<Answer> {
		const limit = new AbortController();
		const timer = setTimeout(() => {
			limit.abort();
		}, TIMEOUT_MS);
		try {
			return await send({ ...this.store, abortSignal: limit.signal });
		} catch (error) {
			throw limit.signal.aborted ? new BlobStoreTimeoutError(error) : error;
		} finally {
			clearTimeout(timer);
		}
	}
}
