/* oxlint-disable typescript/prefer-readonly-parameter-types, vitest/max-expects -- files hold dates; each case walks one story of the storage */
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';

import type * as BlobSdk from '@vercel/blob';
import {
	BlobAccessError,
	BlobNotFoundError,
	del,
	get,
	head,
	issueSignedToken,
	list,
	type ListBlobResultBlob,
	presignUrl,
} from '@vercel/blob';
import { MAX_ATTACHMENT_BYTES } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { logError } from '#/common/error-log';
import type { BlobStoreConfig } from '#/config';
import { CSP_DIRECTIVES } from '#/security/content-security-policy';
import { BlobStorage } from '#/storage/blob-storage';
import { BlobStoreTimeoutError } from '#/storage/blob-store-timeout-error';
import type { FileStorage, UploadFile } from '#/storage/file-storage';
import {
	ADDRESS,
	CONTENT,
	described,
	found,
	HALF,
	halfBody,
	newKey,
	requestOf,
	SIGNED,
	soon,
	STORE,
	STORED_AT,
	TOKEN,
} from '#test/blob-store';

// oxlint-disable-next-line vitest/prefer-import-in-mock -- `list` is generic, so no typed mock fits the module's type
vi.mock('@vercel/blob', async (importOriginal) => ({
	...(await importOriginal<typeof BlobSdk>()),
	del: vi.fn<typeof del>(),
	get: vi.fn<typeof get>(),
	head: vi.fn<typeof head>(),
	issueSignedToken: vi.fn<typeof issueSignedToken>(),
	list: vi.fn<typeof list>(),
	presignUrl: vi.fn<typeof presignUrl>(),
}));

const VARIANTS: readonly (readonly [string, BlobStoreConfig])[] = [
	['the id of the store', STORE],
	['a token', TOKEN],
];

const VALID_UNTIL = new Date('2027-01-15T11:00:00.000Z');
const TIMEOUT_MS = 10_000;

const encoded = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');

const upload = (changes: Partial<UploadFile> = {}): UploadFile => ({
	contentType: 'application/pdf',
	key: newKey(),
	size: CONTENT.length,
	userId: randomUUID(),
	validUntil: VALID_UNTIL,
	...changes,
});

const listed = (pathname: string): ListBlobResultBlob => ({
	downloadUrl: '',
	etag: '',
	pathname,
	size: 1,
	uploadedAt: STORED_AT,
	url: '',
});

// Every request that the storage sends.
const REQUESTS: readonly (readonly [string, (storage: FileStorage) => Promise<unknown>])[] = [
	['uploadTarget', async (storage) => storage.uploadTarget(upload({ validUntil: soon() }))],
	['stat', async (storage) => storage.stat(newKey())],
	['read', async (storage) => storage.read(newKey())],
	['remove', async (storage) => storage.remove([newKey()])],
	['list', async (storage) => storage.list()],
];

/**
 * Lets the real SDK ask, against a store made of `fetchFn`, on a clock that the test moves.
 *
 * @param fetchFn - What the store answers.
 * @returns The storage.
 */
async function storageWith(fetchFn: typeof fetch): Promise<BlobStorage> {
	const actual = await vi.importActual<typeof BlobSdk>('@vercel/blob');
	vi.mocked(del).mockImplementation(actual.del);
	vi.mocked(get).mockImplementation(actual.get);
	vi.mocked(head).mockImplementation(actual.head);
	vi.mocked(issueSignedToken).mockImplementation(actual.issueSignedToken);
	vi.mocked(list).mockImplementation(actual.list);
	vi.stubGlobal('fetch', fetchFn);
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	return new BlobStorage(TOKEN);
}

/**
 * @param signal - The signal of a request.
 * @returns Never: it fails like `fetch` as soon as the request is given up.
 */
async function silence(signal: AbortSignal | null | undefined): Promise<never> {
	if (!signal) throw new TypeError('A request without a time limit');
	await once(signal, 'abort');
	throw signal.reason;
}

/**
 * @param asked - A request.
 * @returns What it fails with.
 */
async function failureOf(asked: Promise<unknown>): Promise<unknown> {
	try {
		return { answer: await asked };
	} catch (error) {
		return error;
	}
}

/**
 * @param failure - From `failureOf`.
 * @returns It, or `waiting` while there is none. So a limit that is too long fails at once.
 */
const soFar = async (failure: Promise<unknown>): Promise<unknown> =>
	Promise.race([failure, Promise.resolve('waiting')]);

/**
 * @param error - Anything thrown.
 * @returns The first line that the app logs for it.
 */
function loggedAs(error: unknown): string {
	const log = vi.fn<(line: string) => void>();
	logError({ error: log }, 'Beispiel', error);
	return log.mock.calls[0][0].split('\n')[0];
}

/**
 * Lets the real SDK sign, against a store that only answers the request for the token.
 *
 * @param credentials - The store.
 * @returns The address of the upload, and what the store was asked.
 */
async function signWith(
	credentials: BlobStoreConfig,
): Promise<{ readonly sent: Headers; readonly to: unknown; readonly url: string }> {
	const actual = await vi.importActual<typeof BlobSdk>('@vercel/blob');
	vi.mocked(issueSignedToken).mockImplementation(actual.issueSignedToken);
	vi.mocked(presignUrl).mockImplementation(actual.presignUrl);
	const file = upload({ validUntil: soon() });
	const scope = {
		allowedContentTypes: [file.contentType],
		maximumSizeInBytes: file.size,
		operations: ['put'],
		pathname: file.key,
		storeId: 'beispiel',
		validUntil: file.validUntil.getTime(),
	};
	const fetchFn = vi
		.fn<typeof fetch>()
		.mockResolvedValue(
			Response.json({ ...SIGNED, delegationToken: `${encoded(scope)}.signature` }),
		);
	vi.stubGlobal('fetch', fetchFn);
	const { url } = await new BlobStorage(credentials).uploadTarget(file);
	const [to, init] = fetchFn.mock.calls[0];
	return { sent: new Headers(init?.headers), to, url };
}

describe('the storage in a Blob store', () => {
	beforeEach(() => {
		vi.mocked(issueSignedToken).mockResolvedValue(SIGNED);
		vi.mocked(presignUrl).mockResolvedValue({ presignedUrl: ADDRESS });
		vi.mocked(del).mockResolvedValue();
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.resetAllMocks();
		vi.unstubAllGlobals();
	});

	describe.each(VARIANTS)('the Blob storage with %s', (_name, credentials) => {
		const storage = new BlobStorage(credentials);

		it('signs an address for this file only', async () => {
			const file = upload();

			await expect(storage.uploadTarget(file)).resolves.toStrictEqual({
				headers: { 'x-content-type': 'application/pdf' },
				url: ADDRESS,
			});

			const limits = {
				allowedContentTypes: ['application/pdf'],
				maximumSizeInBytes: CONTENT.length,
				pathname: file.key,
				validUntil: VALID_UNTIL.getTime(),
			};

			expect(vi.mocked(issueSignedToken).mock.calls).toStrictEqual([
				[{ ...requestOf(credentials), ...limits, operations: ['put'] }],
			]);
			expect(vi.mocked(presignUrl).mock.calls).toStrictEqual([
				[
					SIGNED,
					{
						...limits,
						access: 'private',
						addRandomSuffix: false,
						allowOverwrite: false,
						operation: 'put',
					},
				],
			]);
		});

		it('reports the size of a file', async () => {
			vi.mocked(head).mockResolvedValue(described(CONTENT.length));
			const key = newKey();

			await expect(storage.stat(key)).resolves.toStrictEqual({ size: CONTENT.length });
			expect(vi.mocked(head).mock.calls).toStrictEqual([[key, requestOf(credentials)]]);
		});

		it('reads a file from the store itself, not from its cache', async () => {
			vi.mocked(get).mockResolvedValue(found(new Blob([CONTENT]).stream()));
			const key = newKey();

			const stream = await storage.read(key);

			expect(stream).toBeInstanceOf(Readable);
			// oxlint-disable-next-line vitest/no-conditional-in-test -- only for the types: checked above
			await expect(text(stream ?? Readable.from([]))).resolves.toBe(CONTENT);
			expect(vi.mocked(get).mock.calls).toStrictEqual([
				[key, { ...requestOf(credentials), access: 'private', useCache: false }],
			]);
		});

		it('removes files in one request', async () => {
			const keys = [newKey(), newKey()];

			await storage.remove(keys);

			expect(vi.mocked(del).mock.calls).toStrictEqual([[keys, requestOf(credentials)]]);
		});

		it('lists the attachments page by page', async () => {
			const keys = [newKey(), newKey()];
			vi.mocked(list)
				.mockResolvedValueOnce({ blobs: [listed(keys[0])], cursor: 'next', hasMore: true })
				.mockResolvedValueOnce({ blobs: [listed(keys[1])], hasMore: false });

			await expect(storage.list()).resolves.toStrictEqual({
				cursor: 'next',
				files: [{ key: keys[0], storedAt: STORED_AT }],
			});
			await expect(storage.list('next')).resolves.toStrictEqual({
				files: [{ key: keys[1], storedAt: STORED_AT }],
			});

			const options = { ...requestOf(credentials), prefix: 'attachments/' };

			expect(vi.mocked(list).mock.calls).toStrictEqual([
				[{ ...options, cursor: undefined }],
				[{ ...options, cursor: 'next' }],
			]);
		});
	});

	describe(BlobStorage, () => {
		const storage = new BlobStorage(TOKEN);

		it('answers null for a missing file', async () => {
			vi.mocked(head).mockRejectedValue(new BlobNotFoundError());
			vi.mocked(get).mockResolvedValue(null);

			await expect(storage.stat(newKey())).resolves.toBeNull();
			await expect(storage.read(newKey())).resolves.toBeNull();
		});

		// A file that only seems to be missing would lose its row at the confirmation.
		it('passes every other error on', async () => {
			const refused = new BlobAccessError();
			vi.mocked(head).mockRejectedValue(refused);
			vi.mocked(get).mockRejectedValue(refused);

			await expect(storage.stat(newKey())).rejects.toBe(refused);
			await expect(storage.read(newKey())).rejects.toBe(refused);
		});

		it('goes on after a page that holds only strange files', async () => {
			vi.mocked(list).mockResolvedValue({
				blobs: [listed('attachments/name.pdf'), listed('attachments/')],
				cursor: 'next',
				hasMore: true,
			});

			await expect(storage.list()).resolves.toStrictEqual({ cursor: 'next', files: [] });
		});

		it('asks nothing when there is nothing to remove', async () => {
			await storage.remove([]);

			expect(del).not.toHaveBeenCalled();
		});

		it.each([0, -1, 1.5, Number.NaN, MAX_ATTACHMENT_BYTES + 1])(
			'signs no address for %d bytes',
			async (size) => {
				await expect(storage.uploadTarget(upload({ size }))).rejects.toThrow('upload size');
				expect(issueSignedToken).not.toHaveBeenCalled();
			},
		);

		it.each([
			'attachments/../secret.pdf',
			'attachments/11111111-1111-4111-8111-111111111111.exe',
			'attachments/name.pdf',
			'https://example.org/attachments/11111111-1111-4111-8111-111111111111.pdf',
			'*',
			'',
		])('refuses the key "%s" before it asks the store', async (key) => {
			await expect(storage.uploadTarget(upload({ key }))).rejects.toThrow('storage key');
			await expect(storage.stat(key)).rejects.toThrow('storage key');
			await expect(storage.read(key)).rejects.toThrow('storage key');
			await expect(storage.remove([newKey(), key])).rejects.toThrow('storage key');

			for (const call of [issueSignedToken, head, get, del]) expect(call).not.toHaveBeenCalled();
		});
	});

	// The real SDK without its network: an update that signs in differently, or signs for another
	// address than the policy allows, would only show in production.
	describe('the SDK behind the Blob storage', () => {
		it('uploads to the one address that the policy allows', async () => {
			const { sent, to, url } = await signWith(TOKEN);

			expect(CSP_DIRECTIVES['connect-src']).toContain(url.slice(0, url.indexOf('?')));
			expect(url).toContain('vercel-blob-allow-overwrite=false');
			expect(url).toContain(`vercel-blob-maximum-size-in-bytes=${String(CONTENT.length)}`);
			expect(to).toBe('https://vercel.com/api/blob/signed-token');
			expect(sent.get('authorization')).toBe(`Bearer ${TOKEN.token}`);
		});

		it("signs in to the configured store with Vercel's short-lived token", async () => {
			const expires = Math.floor(Date.now() / 1000) + 3600;
			const oidcToken = `${encoded({})}.${encoded({ exp: expires })}.signature`;
			// How Vercel hands the token of a request to the function.
			const symbol = Symbol.for('@vercel/request-context');
			const context = { get: () => ({ headers: { 'x-vercel-oidc-token': oidcToken } }) };
			Reflect.set(globalThis, symbol, context);
			try {
				const { sent } = await signWith(STORE);

				expect(sent.get('authorization')).toBe(`Bearer ${oidcToken}`);
				expect(sent.get('x-vercel-blob-store-id')).toBe('beispiel');
			} finally {
				Reflect.deleteProperty(globalThis, symbol);
			}
		});
	});

	describe('the time limit of the Blob storage', () => {
		it.each(REQUESTS)('gives up %s after ten seconds, not before', async (_name, ask) => {
			const fetchFn = vi.fn<typeof fetch>(async (_to, init) => silence(init?.signal));
			const storage = await storageWith(fetchFn);

			const failure = failureOf(ask(storage));
			await vi.advanceTimersByTimeAsync(TIMEOUT_MS - 1);

			expect(fetchFn).toHaveBeenCalledOnce();
			await expect(soFar(failure)).resolves.toBe('waiting');

			await vi.advanceTimersByTimeAsync(1);

			await expect(soFar(failure)).resolves.toBeInstanceOf(BlobStoreTimeoutError);
			expect(vi.getTimerCount()).toBe(0);
		});

		// The SDK repeats these ten times by itself, and waits longer each time.
		it('gives up on a store that only fails, too', async () => {
			const fetchFn = vi.fn<typeof fetch>(async () => {
				await Promise.resolve();
				return new Response('', { status: 503 });
			});
			const storage = await storageWith(fetchFn);

			const failure = failureOf(storage.stat(newKey()));
			await vi.advanceTimersByTimeAsync(TIMEOUT_MS);

			expect(fetchFn.mock.calls.length).toBeGreaterThan(1);
			await expect(soFar(failure)).resolves.toBeInstanceOf(BlobStoreTimeoutError);
		});

		it.each([
			['stat', 'BlobRequestAbortedError'],
			['read', 'DOMException 20'],
		] as const)('names the store in the log when it gives up %s', async (method, cause) => {
			const storage = await storageWith(async (_to, init) => silence(init?.signal));

			const failure = failureOf(storage[method](newKey()));
			await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
			const error = await soFar(failure);

			expect(loggedAs(error)).toBe(`Beispiel: BlobStoreTimeoutError, caused by ${cause}`);
			expect(String(error)).toBe('BlobStoreTimeoutError: The Blob store did not answer in time');
		});

		it('does not cut a download that takes longer', async () => {
			const { controller, stream } = halfBody();
			const storage = await storageWith(async (_to, init) => {
				// The signal of `fetch` ends the body too.
				init?.signal?.addEventListener('abort', () => {
					controller.error(init.signal?.reason);
				});
				await Promise.resolve();
				return new Response(stream);
			});

			const file = await storage.read(newKey());
			await vi.advanceTimersByTimeAsync(TIMEOUT_MS * 6);
			controller.enqueue(Buffer.from(CONTENT.slice(HALF.length)));
			controller.close();

			// oxlint-disable-next-line vitest/no-conditional-in-test -- only for the types: '' fails too
			await expect(text(file ?? Readable.from([]))).resolves.toBe(CONTENT);
		});

		it('leaves no timer behind when the store refuses', async () => {
			const storage = await storageWith(async () => {
				await Promise.resolve();
				return new Response('', { status: 403 });
			});

			await expect(storage.read(newKey())).rejects.toThrow('403');
			expect(vi.getTimerCount()).toBe(0);
		});
	});
});
