/* oxlint-disable typescript/prefer-readonly-parameter-types -- streams */
import { del, get, head, issueSignedToken, presignUrl } from '@vercel/blob';
import {
	API_PATHS,
	createdResponseSchema,
	type UploadTicket,
	uploadTicketSchema,
} from '@wegweiser/shared';
import { eq } from 'drizzle-orm';
import type request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import { sections, taskAttachments } from '#/db/schema';
import { BlobStorage } from '#/storage/blob-storage';
import { FILE_STORAGE, type FileStorage } from '#/storage/file-storage';
import { signUploadToken } from '#/storage/upload-token';
import {
	ADDRESS,
	CONTENT,
	described,
	found,
	halfBody,
	newKey,
	requestOf,
	SIGNED,
	soon,
	TOKEN,
} from '#test/blob-store';
import { captureLogs } from '#test/logs';
import { createProject } from '#test/projects';
import { createTestApp, TEST_CONFIG, type TestApp } from '#test/test-app';
import { answerOf, type SignedIn, signedIn, write } from '#test/users';

vi.mock(import('@vercel/blob'), async (importOriginal) => ({
	...(await importOriginal()),
	del: vi.fn<typeof del>(),
	get: vi.fn<typeof get>(),
	head: vi.fn<typeof head>(),
	issueSignedToken: vi.fn<typeof issueSignedToken>(),
	presignUrl: vi.fn<typeof presignUrl>(),
}));

describe('the app with a Blob store', () => {
	let app: TestApp;
	let admin: SignedIn;

	beforeEach(async () => {
		vi.mocked(issueSignedToken).mockResolvedValue(SIGNED);
		vi.mocked(presignUrl).mockResolvedValue({ presignedUrl: ADDRESS });
		vi.mocked(del).mockResolvedValue();
		app = await createTestApp({ config: { blobStore: TOKEN } });
		admin = await signedIn(app);
	});

	afterEach(async () => {
		await app.close();
		vi.restoreAllMocks();
		vi.resetAllMocks();
	});

	/** @returns The answer to the announcement of a file of `CONTENT.length` bytes. */
	async function announce(): Promise<UploadTicket> {
		const projectId = await createProject(app, admin.cookie, 'Dach');
		const db = app.get<Db>(DB);
		const [section] = await db.select().from(sections).where(eq(sections.projectId, projectId));
		const task = await write(app, admin.cookie, [
			'post',
			`${API_PATHS.projects}/${projectId}/tasks`,
		]).send({ name: 'Dachrinne', sectionId: section.id });
		const { id } = createdResponseSchema.parse(task.body);
		const announced = await write(app, admin.cookie, [
			'post',
			`${API_PATHS.tasks}/${id}/attachments`,
		]).send({ name: 'Angebot.pdf', size: CONTENT.length, type: '' });
		return uploadTicketSchema.parse(announced.body);
	}

	/**
	 * @param id - The attachment.
	 * @param size - What the store says about its file.
	 * @returns The answer to the confirmation.
	 */
	async function confirm(id: string, size: number): Promise<request.Response> {
		vi.mocked(head).mockResolvedValue(described(size));
		return write(app, admin.cookie, ['post', `${API_PATHS.attachments}/${id}/confirm`]);
	}

	/**
	 * Downloads an attachment over a real connection.
	 *
	 * @param body - What the store sends.
	 * @param signal - Drops the connection.
	 * @returns The answer, as soon as it begins.
	 */
	async function downloadOf(
		body: ReadableStream<Uint8Array>,
		signal?: AbortSignal,
	): Promise<Response> {
		const { id } = await announce();
		await confirm(id, CONTENT.length);
		vi.mocked(get).mockResolvedValue(found(body));
		await app.listen(0, '127.0.0.1');
		return fetch(`${await app.getUrl()}${API_PATHS.attachments}/${id}/file`, {
			headers: { Cookie: admin.cookie },
			signal,
		});
	}

	it('hands out the signed address, and refuses a file with fewer bytes', async () => {
		const { id, upload: target } = await announce();
		const db = app.get<Db>(DB);
		const [{ storageKey }] = await db.select().from(taskAttachments);

		expect(app.get<FileStorage>(FILE_STORAGE)).toBeInstanceOf(BlobStorage);
		expect(target).toStrictEqual({
			headers: { 'x-content-type': 'application/pdf' },
			url: ADDRESS,
		});

		// The store takes fewer bytes than announced: only the confirmation can refuse them.
		const confirmed = await confirm(id, CONTENT.length - 1);

		expect(answerOf(confirmed)).toStrictEqual({
			body: { error: 'upload_failed' },
			status: 400,
		});
		expect(vi.mocked(del).mock.calls).toStrictEqual([[[storageKey], requestOf(TOKEN)]]);
		await expect(db.select().from(taskAttachments)).resolves.toStrictEqual([]);
	});

	it('drops the connection when the store breaks off, so half a file never looks whole', async () => {
		const logs = captureLogs();
		const { controller, stream } = halfBody();

		const res = await downloadOf(stream);
		controller.error(new RangeError('attachments/beispiel.pdf'));

		expect(res.status).toBe(200);
		expect(res.headers.get('content-length')).toBe(String(CONTENT.length));
		await expect(res.text()).rejects.toThrow('terminated');
		expect(logs()).toContain('Sending an attachment failed: RangeError');
		expect(logs()).not.toContain('beispiel.pdf');
	});

	it('stops reading from the store when the person cancels the download', async () => {
		const { cancelled, stream } = halfBody();
		const person = new AbortController();

		const res = await downloadOf(stream, person.signal);

		expect(res.status).toBe(200);
		expect(cancelled).not.toHaveBeenCalled();

		person.abort();

		await vi.waitFor(() => {
			expect(cancelled).toHaveBeenCalledOnce();
		});
	});

	// The disk storage would take this token, from this person.
	it('takes no upload itself', async () => {
		const claim = {
			key: newKey(),
			size: CONTENT.length,
			userId: admin.id,
			validUntil: soon(),
		};
		const token = signUploadToken(claim, TEST_CONFIG.authSecret);

		const res = await write(app, admin.cookie, ['put', `/api/uploads/${token}`]).send(CONTENT);

		expect(answerOf(res)).toStrictEqual({ body: { error: 'not_found' }, status: 404 });
	});
});
