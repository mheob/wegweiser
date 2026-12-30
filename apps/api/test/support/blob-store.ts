/* oxlint-disable typescript/prefer-readonly-parameter-types -- streams, and what the SDK answers */
import { randomUUID } from 'node:crypto';

import type { GetBlobResult, HeadBlobResult } from '@vercel/blob';
import { expect, vi } from 'vite-plus/test';

import type { BlobStoreConfig } from '#/config';

// Invented values: no such store and no such token exist.
export const STORE = { storeId: 'store_beispiel' };
export const TOKEN = { token: 'vercel_blob_rw_beispiel_geheim' };

export const SIGNED = {
	clientSigningToken: 'signing',
	delegationToken: 'delegation',
	validUntil: 1,
};
export const ADDRESS = 'https://vercel.com/api/blob/?pathname=beispiel';
export const STORED_AT = new Date('2027-01-15T10:00:00.000Z');
export const CONTENT = 'Beispielinhalt';
export const HALF = 'Beispiel';

export const newKey = (): string => `attachments/${randomUUID()}.pdf`;

const MINUTE_MS = 60_000;
export const soon = (): Date => new Date(Date.now() + MINUTE_MS);

export const described = (size: number): HeadBlobResult => ({
	cacheControl: '',
	contentDisposition: '',
	contentType: 'application/pdf',
	downloadUrl: '',
	etag: '',
	pathname: '',
	size,
	uploadedAt: STORED_AT,
	url: '',
});

/**
 * @param stream - The bytes, as the store sends them.
 * @returns Its answer to a download.
 */
export const found = (stream: ReadableStream<Uint8Array>): GetBlobResult => ({
	blob: described(CONTENT.length),
	headers: new Headers(),
	statusCode: 200,
	stream,
});

export interface SlowBody {
	/** Called when nobody wants the rest any more. */
	readonly cancelled: () => void;
	/** Sends the rest, or breaks off. */
	readonly controller: ReadableStreamDefaultController<Uint8Array>;
	readonly stream: ReadableStream<Uint8Array>;
}

/** @returns A body of which only the first half has come. */
export function halfBody(): SlowBody {
	const cancelled = vi.fn<() => void>();
	const controllers: ReadableStreamDefaultController<Uint8Array>[] = [];
	const stream = new ReadableStream<Uint8Array>({
		cancel: cancelled,
		start(controller) {
			controllers.push(controller);
		},
	});
	const [controller] = controllers;
	controller.enqueue(Buffer.from(HALF));
	return { cancelled, controller, stream };
}

/**
 * @param credentials - The store.
 * @returns What every request to it carries: who asks, and a limit to the SDK's own retries.
 */
export const requestOf = (credentials: BlobStoreConfig): object => ({
	...credentials,
	// oxlint-disable-next-line typescript/no-unsafe-assignment -- an asymmetric matcher
	abortSignal: expect.any(AbortSignal),
});
