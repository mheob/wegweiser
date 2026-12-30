/* oxlint-disable typescript/prefer-readonly-parameter-types, vitest/max-expects -- files hold dates; each case walks one story of the storage */
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';

import type * as BlobSdk from '@vercel/blob';
import {
	BlobAccessError,
	BlobNotFoundError,
	del,
	get,
	type GetBlobResult,
	head,
	type HeadBlobResult,
	issueSignedToken,
	list,
	type ListBlobResultBlob,
	presignUrl,
} from '@vercel/blob';
import {
	API_PATHS,
	createdResponseSchema,
	MAX_ATTACHMENT_BYTES,
	uploadTicketSchema,
} from '@wegweiser/shared';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import type { BlobStoreConfig } from '#/config';
import { DB, type Db } from '#/db/client';
import { sections, taskAttachments } from '#/db/schema';
import { CSP_DIRECTIVES } from '#/security/content-security-policy';
import { BlobStorage } from '#/storage/blob-storage';
import { FILE_STORAGE, type FileStorage, type UploadFile } from '#/storage/file-storage';
import { createProject } from '#test/projects';
import { createTestApp } from '#test/test-app';
import { answerOf, signedIn, write, writeRequest } from '#test/users';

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

// Invented values: no such store and no such token exist.
const STORE = { storeId: 'store_beispiel' };
const TOKEN = { token: 'vercel_blob_rw_beispiel_geheim' };
const VARIANTS: readonly (readonly [string, BlobStoreConfig])[] = [
	['the id of the store', STORE],
	['a token', TOKEN],
];

const SIGNED = { clientSigningToken: 'signing', delegationToken: 'delegation', validUntil: 1 };
const ADDRESS = 'https://vercel.com/api/blob/?pathname=beispiel';
const VALID_UNTIL = new Date('2027-01-15T11:00:00.000Z');
const STORED_AT = new Date('2027-01-15T10:00:00.000Z');
const CONTENT = 'Beispielinhalt';

const encoded = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');

const newKey = (): string => `attachments/${randomUUID()}.pdf`;

const upload = (changes: Partial<UploadFile> = {}): UploadFile => ({
	contentType: 'application/pdf',
	key: newKey(),
	size: CONTENT.length,
	userId: randomUUID(),
	validUntil: VALID_UNTIL,
	...changes,
});

const described = (size: number): HeadBlobResult => ({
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

const listed = (pathname: string): ListBlobResultBlob => ({
	downloadUrl: '',
	etag: '',
	pathname,
	size: 1,
	uploadedAt: STORED_AT,
	url: '',
});

/**
 * @param content - What the store holds.
 * @returns Its answer to a download.
 */
function found(content: string): GetBlobResult {
	const { body } = new Response(content);
	if (body === null) throw new TypeError('No body');
	return { blob: described(content.length), headers: new Headers(), statusCode: 200, stream: body };
}

/**
 * @param credentials - The store.
 * @returns What every request to it carries: who asks, and a limit to the SDK's own retries.
 */
const requestOf = (credentials: BlobStoreConfig): object => ({
	...credentials,
	// oxlint-disable-next-line typescript/no-unsafe-assignment -- an asymmetric matcher
	abortSignal: expect.any(AbortSignal),
});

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
	const file = upload({ validUntil: new Date(Date.now() + 60_000) });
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
			vi.mocked(get).mockResolvedValue(found(CONTENT));
			const key = newKey();

			const stream = await storage.read(key);

			expect(stream).toBeInstanceOf(Readable);
			// oxlint-disable-next-line vitest/no-conditional-in-test -- only for the types: checked above
			await expect(text(stream ?? Readable.from([]))).resolves.toBe(CONTENT);
			expect(vi.mocked(get).mock.calls).toStrictEqual([
				[key, { ...credentials, access: 'private', useCache: false }],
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

	describe('the app with a Blob store', () => {
		it('hands out the signed address, and refuses a file with fewer bytes', async () => {
			const app = await createTestApp({ config: { blobStore: TOKEN } });
			try {
				const admin = await signedIn(app);
				const projectId = await createProject(app, admin.cookie, 'Dach');
				const db = app.get<Db>(DB);
				const [section] = await db.select().from(sections).where(eq(sections.projectId, projectId));
				const task = await write(app, admin.cookie, [
					'post',
					`${API_PATHS.projects}/${projectId}/tasks`,
				]).send({ name: 'Dachrinne', sectionId: section.id });
				const { id: taskId } = createdResponseSchema.parse(task.body);
				const announced = await write(app, admin.cookie, [
					'post',
					`${API_PATHS.tasks}/${taskId}/attachments`,
				]).send({ name: 'Angebot.pdf', size: CONTENT.length, type: '' });
				const { id, upload: target } = uploadTicketSchema.parse(announced.body);
				const [{ storageKey }] = await db.select().from(taskAttachments);

				expect(app.get<FileStorage>(FILE_STORAGE)).toBeInstanceOf(BlobStorage);
				expect(target).toStrictEqual({
					headers: { 'x-content-type': 'application/pdf' },
					url: ADDRESS,
				});

				// The store takes fewer bytes than announced: only the confirmation can refuse them.
				vi.mocked(head).mockResolvedValue(described(CONTENT.length - 1));
				const confirmed = await write(app, admin.cookie, [
					'post',
					`${API_PATHS.attachments}/${id}/confirm`,
				]);

				expect(answerOf(confirmed)).toStrictEqual({
					body: { error: 'upload_failed' },
					status: 400,
				});
				expect(vi.mocked(del).mock.calls).toStrictEqual([[[storageKey], requestOf(TOKEN)]]);
				await expect(db.select().from(taskAttachments)).resolves.toStrictEqual([]);
			} finally {
				await app.close();
			}
		});

		it('takes no upload itself', async () => {
			const app = await createTestApp({ config: { blobStore: STORE } });
			try {
				const res = await writeRequest(app, 'put', '/api/uploads/beispiel').send('x');

				expect(answerOf(res)).toStrictEqual({ body: { error: 'not_found' }, status: 404 });
			} finally {
				await app.close();
			}
		});
	});
});
