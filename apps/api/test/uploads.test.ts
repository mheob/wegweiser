import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, open, readFile, readdir, rm } from 'node:fs/promises';
import { IncomingMessage, request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { MAX_ATTACHMENT_BYTES } from '@wegweiser/shared';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { FILE_STORAGE, type FileStorage, UPLOAD_VALIDITY_MS } from '#/storage/file-storage';
import { TEST_CONFIG, createTestApp, type TestApp } from '#test/test-app';
import { answerOf, signedIn, writeRequest, type SignedIn } from '#test/users';

const NOW = new Date('2027-01-15T10:00:00.000Z');
// Well over the 100 KiB that the body parsers take.
const SIZE = 300_000;

describe('pUT /api/uploads/:token', () => {
	let folder: string;
	let app: TestApp;
	let person: SignedIn;
	let now: Date;

	beforeEach(async () => {
		now = NOW;
		folder = await mkdtemp(path.join(tmpdir(), 'wegweiser-uploads-'));
		app = await createTestApp({ clock: { now: () => now }, config: { fileStorageDir: folder } });
		person = await signedIn(app, { roles: ['board'] });
	});

	afterEach(async () => {
		vi.restoreAllMocks();
		await app.close();
		await rm(folder, { force: true, recursive: true });
	});

	interface Target {
		readonly key: string;
		readonly url: string;
		readonly headers: Readonly<Record<string, string>>;
	}

	async function target(
		size: number,
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- literals
		{ contentType = 'application/pdf', userId = person.id } = {},
	): Promise<Target> {
		const key = `attachments/${randomUUID()}.pdf`;
		const ticket = await app.get<FileStorage>(FILE_STORAGE).uploadTarget({
			contentType,
			key,
			size,
			userId,
			validUntil: new Date(NOW.getTime() + UPLOAD_VALIDITY_MS),
		});
		return { key, ...ticket };
	}

	// A string for the types that supertest would otherwise serialize a `Buffer` into.
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a buffer
	const put = (url: string, body: Buffer | string, contentType = 'application/pdf'): request.Test =>
		writeRequest(app, 'put', url)
			.set('Cookie', person.cookie)
			.set('Content-Type', contentType)
			.send(body);

	/** Nothing stored, and no half file left over. */
	async function expectNoFile(): Promise<void> {
		const names = await Promise.all(
			['attachments', 'incoming'].map(async (sub) =>
				readdir(path.join(folder, sub)).catch(() => []),
			),
		);

		expect(names).toStrictEqual([[], []]);
	}

	/**
	 * Starts the app's server, unless it listens already.
	 *
	 * @returns Its port.
	 */
	async function listen(): Promise<number> {
		const server = app.getHttpServer();
		if (!server.listening) {
			const listening = once(server, 'listening');
			server.listen(0);
			await listening;
		}
		const address = server.address();
		if (address === null || typeof address === 'string') throw new TypeError('No port');
		return address.port;
	}

	/**
	 * Sends the body in chunks, without `Content-Length`, which supertest cannot do.
	 *
	 * @param url - The upload address.
	 * @param chunks - The body.
	 * @returns The status of the answer.
	 */
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- buffers
	async function putChunked(url: string, chunks: readonly Buffer[]): Promise<number | undefined> {
		const port = await listen();
		const upload = httpRequest({
			headers: { Cookie: person.cookie, Origin: TEST_CONFIG.appOrigin },
			method: 'PUT',
			path: url,
			port,
		});
		const answered: Promise<unknown[]> = once(upload, 'response');
		for (const chunk of chunks) upload.write(chunk);
		upload.end();
		const [response] = await answered;
		if (!(response instanceof IncomingMessage)) throw new TypeError('No answer');
		response.resume();
		return response.statusCode;
	}

	it('stores the bytes as they are sent', async () => {
		const body = Buffer.alloc(SIZE, 7);
		const { headers, key, url } = await target(SIZE);

		const res = await put(url, body);

		expect(url).toMatch(/^\/api\/uploads\/[\w.-]+$/u);
		expect(headers).toStrictEqual({ 'Content-Type': 'application/pdf' });
		expect(res.status).toBe(204);
		await expect(readFile(path.join(folder, key))).resolves.toStrictEqual(body);
	});

	// The parsers of the other routes must not read or limit an upload, whatever it claims to be.
	it.each(['application/json', 'application/x-www-form-urlencoded', 'text/plain'])(
		'does not parse a body declared as %s',
		async (contentType) => {
			const body = 'a'.repeat(SIZE);
			const { key, url } = await target(SIZE);

			const res = await put(url, body, contentType);

			expect(res.status).toBe(204);
			await expect(readFile(path.join(folder, key), 'utf8')).resolves.toBe(body);
		},
	);

	it('does not parse a body below another spelling of the path', async () => {
		const { url } = await target(SIZE);

		const res = await put(
			url.replace('/api/uploads/', '/API/Uploads/'),
			'a'.repeat(SIZE),
			'application/json',
		);

		expect(res.status).toBe(204);
	});

	it('takes a file of the largest size', async () => {
		const { url } = await target(MAX_ATTACHMENT_BYTES);

		const res = await put(url, Buffer.alloc(MAX_ATTACHMENT_BYTES));

		expect(res.status).toBe(204);
	});

	it.each([
		['one byte too many', SIZE + 1, 413, 'request_failed'],
		['one byte too few', SIZE - 1, 400, 'invalid_request'],
		// oxlint-disable-next-line eslint/max-params -- one row of the table
	])('refuses %s and keeps no file', async (_case, sent, status, error) => {
		const { url } = await target(SIZE);

		const res = await put(url, Buffer.alloc(sent));

		expect(answerOf(res)).toStrictEqual({ body: { error }, status });

		await expectNoFile();
	});

	it.each([
		['too many', 1, 413],
		['too few', -1, 400],
	])('refuses %s bytes sent without a length', async (_case, difference, status) => {
		const { url } = await target(SIZE);
		const chunks = [Buffer.alloc(SIZE / 2), Buffer.alloc(SIZE / 2 + difference)];

		await expect(putChunked(url, chunks)).resolves.toBe(status);

		await expectNoFile();
	});

	it('keeps no file when the connection drops', async () => {
		const { url } = await target(SIZE);
		const port = await listen();
		const upload = httpRequest({
			headers: {
				'Content-Length': SIZE,
				Cookie: person.cookie,
				Origin: TEST_CONFIG.appOrigin,
			},
			method: 'PUT',
			path: url,
			port,
		});
		upload.on('error', () => {
			// The destroyed request reports itself; the test expects that.
		});
		upload.write(Buffer.alloc(SIZE / 2));
		await vi.waitFor(async () => {
			await expect(readdir(path.join(folder, 'incoming'))).resolves.toHaveLength(1);
		});

		upload.destroy();

		await vi.waitFor(expectNoFile);
	});

	// A client that is still sending must be able to finish, or it may never see the answer.
	it('reads the rest of the body when the disk fails', async () => {
		const { url } = await target(MAX_ATTACHMENT_BYTES);
		const probe = await open(path.join(folder, 'probe'), 'w');
		await probe.close();
		// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Node exports no `FileHandle` class
		vi.spyOn(Object.getPrototypeOf(probe) as typeof probe, 'writeFile').mockRejectedValue(
			new Error('disk full'),
		);
		const port = await listen();
		let received: IncomingMessage | undefined;
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Node's request
		app.getHttpServer().once('request', (incoming: IncomingMessage) => {
			received = incoming;
		});
		const upload = httpRequest({
			headers: {
				'Content-Length': MAX_ATTACHMENT_BYTES,
				Cookie: person.cookie,
				Origin: TEST_CONFIG.appOrigin,
			},
			method: 'PUT',
			path: url,
			port,
		});
		let status: number | undefined = 0;
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Node's response
		upload.on('response', (response: IncomingMessage) => {
			status = response.statusCode;
			response.resume();
		});
		upload.end(Buffer.alloc(MAX_ATTACHMENT_BYTES));

		await vi.waitFor(() => {
			expect({ read: received?.readableEnded, status }).toStrictEqual({ read: true, status: 500 });
		});
		upload.destroy();
		await expectNoFile();
	});

	it('refuses a second upload of the same key', async () => {
		const { key, url } = await target(SIZE);
		await put(url, Buffer.alloc(SIZE, 1)).expect(204);

		const res = await put(url, Buffer.alloc(SIZE, 2));

		expect(answerOf(res)).toStrictEqual({ body: { error: 'request_failed' }, status: 409 });
		await expect(readFile(path.join(folder, key))).resolves.toStrictEqual(Buffer.alloc(SIZE, 1));
	});

	it('refuses an expired token', async () => {
		const { url } = await target(SIZE);
		now = new Date(NOW.getTime() + UPLOAD_VALIDITY_MS);

		const res = await put(url, Buffer.alloc(SIZE));

		expect(answerOf(res)).toStrictEqual({ body: { error: 'forbidden' }, status: 403 });

		await expectNoFile();
	});

	it.each([
		[
			'a changed size',
			(token: string) => {
				const [payload, mac] = token.split('.');
				const claim = Buffer.from(payload, 'base64url').toString().replace('100', '999');
				return `${Buffer.from(claim).toString('base64url')}.${mac}`;
			},
		],
		// oxlint-disable-next-line vitest/no-conditional-in-test -- picks a character that differs
		['a changed hash', (token: string) => token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A')],
		['no hash', (token: string) => token.split('.')[0]],
		['more parts', (token: string) => `${token}.x`],
		['nonsense', () => 'nonsense'],
	])('refuses a token with %s', async (_case, alter) => {
		const { url } = await target(100);
		const prefix = '/api/uploads/';

		const res = await put(prefix + alter(url.slice(prefix.length)), Buffer.alloc(100));

		expect(answerOf(res)).toStrictEqual({ body: { error: 'forbidden' }, status: 403 });

		await expectNoFile();
	});

	it("refuses another person's token", async () => {
		const other = await signedIn(app, { name: 'Erika Beispiel', roles: ['board'] });
		const { url } = await target(SIZE, { userId: other.id });

		const res = await put(url, Buffer.alloc(SIZE));

		expect(answerOf(res)).toStrictEqual({ body: { error: 'forbidden' }, status: 403 });

		await expectNoFile();
	});

	it('needs a session', async () => {
		const { url } = await target(SIZE);

		const res = await writeRequest(app, 'put', url).send(Buffer.alloc(SIZE));

		expect(answerOf(res)).toStrictEqual({ body: { error: 'unauthenticated' }, status: 401 });

		await expectNoFile();
	});

	it("needs the app's origin", async () => {
		const { url } = await target(SIZE);

		const res = await request(app.getHttpServer())
			.put(url)
			.set('Origin', 'https://fremd.example.org')
			.set('Cookie', person.cookie)
			.send(Buffer.alloc(SIZE));

		expect(answerOf(res)).toStrictEqual({ body: { error: 'forbidden' }, status: 403 });

		await expectNoFile();
	});
});

describe('without a disk storage', () => {
	it('has no storage and no upload route', async () => {
		const bare = await createTestApp();
		try {
			expect(bare.get(FILE_STORAGE)).toBeNull();

			const res = await writeRequest(bare, 'put', '/api/uploads/beispiel').send('x');

			expect(answerOf(res)).toStrictEqual({ body: { error: 'not_found' }, status: 404 });
		} finally {
			await bare.close();
		}
	});
});
