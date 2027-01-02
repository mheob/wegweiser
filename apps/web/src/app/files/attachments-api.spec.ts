/* oxlint-disable typescript/prefer-readonly-parameter-types -- test doubles are mutable */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_PATHS } from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { AttachmentsApi } from '#/files/attachments-api';
import type { FileOwner } from '#/files/file-owner';
import { FileReloads } from '#/files/file-reloads';
import { exampleFile } from '#/files/testing/fake-attachments-api';
import { ProjectsApi } from '#/projects/projects-api';

const TASK_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const TASK: FileOwner = { id: TASK_ID, kind: 'task' };
const DATE: FileOwner = { id: TASK_ID, kind: 'maintenance' };
const CONFIRMATION: FileOwner = { id: TASK_ID, kind: 'confirmation' };
const FILE_ID = 'eeeeeeee-0000-4000-8000-000000000001';
const NO_CONTENT = { status: 204, statusText: 'No Content' };

/** What the browser does with one request, driven by the spec. */
class FakeRequest extends EventTarget {
	public static last: FakeRequest | null = null;
	public readonly upload = new EventTarget();
	public readonly headers: Record<string, string> = {};
	public opened: readonly string[] = [];
	public body: unknown = null;
	public status = 0;
	public withCredentials = false;

	public constructor() {
		super();
		FakeRequest.last = this;
	}

	public open(...args: readonly string[]): void {
		this.opened = args;
	}

	public setRequestHeader(name: string, value: string): void {
		this.headers[name] = value;
	}

	public send(body: unknown): void {
		this.body = body;
	}

	public abort(): void {
		this.end(0);
	}

	public end(status: number): void {
		this.status = status;
		this.dispatchEvent(new Event('loadend'));
	}
}

function request(): FakeRequest {
	assert(FakeRequest.last);
	return FakeRequest.last;
}

describe(AttachmentsApi, () => {
	let http: HttpTestingController;
	let api: AttachmentsApi;
	const reload = vi.fn<() => void>();

	beforeEach(() => {
		reload.mockClear();
		FakeRequest.last = null;
		vi.stubGlobal('XMLHttpRequest', FakeRequest);
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				{ provide: ProjectsApi, useValue: { reload } },
			],
		});
		http = TestBed.inject(HttpTestingController);
		api = TestBed.inject(AttachmentsApi);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
		http.verify();
	});

	it('announces a file and answers where to send it, without a reload', async () => {
		const file = { name: 'Angebot.pdf', size: 3, type: 'application/pdf' };
		const ticket = { id: FILE_ID, upload: { headers: { 'X-A': 'b' }, url: '/api/uploads/t' } };
		const result = api.announce(TASK, file);
		const sent = http.expectOne(`${API_PATHS.tasks}/${TASK_ID}/attachments`);

		expect(sent.request.method).toBe('POST');
		expect(sent.request.body).toStrictEqual(file);

		sent.flush(ticket);

		await expect(result).resolves.toStrictEqual({ ok: true, value: ticket });
		expect(reload).not.toHaveBeenCalled();
	});

	it('answers a failure for an unreadable ticket', async () => {
		const result = api.announce(TASK, { name: 'a.pdf', size: 3, type: '' });
		http.expectOne(`${API_PATHS.tasks}/${TASK_ID}/attachments`).flush({ id: 'no' });

		await expect(result).resolves.toStrictEqual({ error: 'request_failed', ok: false });
	});

	it.each([
		{
			method: 'POST',
			name: 'confirm' as const,
			url: `${API_PATHS.attachments}/${FILE_ID}/confirm`,
		},
		{ method: 'DELETE', name: 'remove' as const, url: `${API_PATHS.attachments}/${FILE_ID}` },
	])('loads the tasks again after $name', async ({ method, name, url }) => {
		const result = api[name](TASK, FILE_ID);
		http.expectOne({ method, url }).flush(null, NO_CONTENT);

		await expect(result).resolves.toStrictEqual({ ok: true, value: undefined });
		expect(reload).toHaveBeenCalledOnce();
	});

	it('announces a file of an execution at its date', async () => {
		const ticket = { id: FILE_ID, upload: { headers: {}, url: '/api/uploads/t' } };
		const result = api.announce(DATE, { name: 'a.pdf', size: 3, type: '' });
		http
			.expectOne({ method: 'POST', url: `/api/maintenance/dates/${TASK_ID}/files` })
			.flush(ticket);

		await expect(result).resolves.toStrictEqual({ ok: true, value: ticket });
	});

	it('announces a photo at the confirmation of its weeks', async () => {
		const ticket = { id: FILE_ID, upload: { headers: {}, url: '/api/uploads/t' } };
		const result = api.announce(CONFIRMATION, { name: 'a.jpg', size: 3, type: '' });
		http
			.expectOne({ method: 'POST', url: `/api/maintenance/confirmations/${TASK_ID}/files` })
			.flush(ticket);

		await expect(result).resolves.toStrictEqual({ ok: true, value: ticket });
	});

	it.each([
		{ method: 'POST', name: 'confirm' as const, url: `/api/maintenance/files/${FILE_ID}/confirm` },
		{ method: 'DELETE', name: 'remove' as const, url: `/api/maintenance/files/${FILE_ID}` },
	])('loads the maintenance again after $name of its file', async ({ method, name, url }) => {
		const maintenance = vi.fn<() => void>();
		TestBed.inject(FileReloads).watchMaintenance(maintenance);
		const result = api[name](DATE, FILE_ID);
		http.expectOne({ method, url }).flush(null, NO_CONTENT);

		await expect(result).resolves.toStrictEqual({ ok: true, value: undefined });
		expect(maintenance).toHaveBeenCalledOnce();
		expect(reload).not.toHaveBeenCalled();
	});

	it('answers that a date is gone', async () => {
		const result = api.announce(DATE, { name: 'a.pdf', size: 3, type: '' });
		http
			.expectOne(`/api/maintenance/dates/${TASK_ID}/files`)
			.flush({ error: 'not_found' }, { status: 404, statusText: 'Not Found' });

		await expect(result).resolves.toStrictEqual({ error: 'not_found', ok: false });
	});

	it.each([
		{ address: `/api/attachments/${FILE_ID}/file`, owner: TASK },
		{ address: `/api/maintenance/files/${FILE_ID}/file`, owner: DATE },
		{ address: `/api/maintenance/files/${FILE_ID}/file`, owner: CONFIRMATION },
	])('downloads a file of a $owner.kind from $address', ({ address, owner }) => {
		expect(api.address(owner, FILE_ID)).toBe(address);
	});

	it('sends the bytes with the headers of the ticket and tells the progress', async () => {
		const file = exampleFile('a.pdf');
		const progress = vi.fn<(share: number) => void>();
		const result = api.send({ headers: { 'X-A': 'b' }, url: '/api/uploads/t' }, file, {
			progress,
			signal: new AbortController().signal,
		});

		expect(request().opened).toStrictEqual(['PUT', '/api/uploads/t']);
		expect(request().headers).toStrictEqual({ 'X-A': 'b' });
		expect(request().body).toBe(file);

		request().upload.dispatchEvent(
			new ProgressEvent('progress', { lengthComputable: true, loaded: 1, total: 4 }),
		);
		request().end(204);

		await expect(result).resolves.toStrictEqual({ ok: true, value: undefined });
		expect(progress.mock.calls).toStrictEqual([[0.25]]);
	});

	// The storage may be another service: it gets no cookies and no header of the app.
	it('sends another host nothing but the file and the headers of the ticket', async () => {
		const file = exampleFile('a.pdf');
		const headers = { 'x-content-type': 'application/pdf' };
		const url = 'https://vercel.com/api/blob/?pathname=beispiel';
		const result = api.send({ headers, url }, file, {
			progress: vi.fn<() => void>(),
			signal: new AbortController().signal,
		});

		expect(request().opened).toStrictEqual(['PUT', url]);
		expect(request().headers).toStrictEqual(headers);
		expect(request().withCredentials).toBe(false);
		expect(request().body).toBe(file);

		request().end(200);

		await expect(result).resolves.toStrictEqual({ ok: true, value: undefined });
	});

	it.each([0, 400, 403, 409, 413])(
		'answers that the upload failed for status %i',
		async (status) => {
			const result = api.send({ headers: {}, url: '/api/uploads/t' }, exampleFile('a.pdf'), {
				progress: vi.fn<() => void>(),
				signal: new AbortController().signal,
			});
			request().end(status);

			await expect(result).resolves.toStrictEqual({ error: 'upload_failed', ok: false });
		},
	);

	it.each(['open', 'setRequestHeader'] as const)(
		'answers that the upload failed when %s throws',
		async (method) => {
			vi.spyOn(FakeRequest.prototype, method).mockImplementation(() => {
				throw new SyntaxError('invalid');
			});
			const target = { headers: { 'X-A': 'b' }, url: 'https://' };
			const result = api.send(target, exampleFile('a.pdf'), {
				progress: vi.fn<() => void>(),
				signal: new AbortController().signal,
			});

			await expect(result).resolves.toStrictEqual({ error: 'upload_failed', ok: false });
		},
	);

	it('ends the request when the upload is given up', async () => {
		const controller = new AbortController();
		const result = api.send({ headers: {}, url: '/api/uploads/t' }, exampleFile('a.pdf'), {
			progress: vi.fn<() => void>(),
			signal: controller.signal,
		});

		controller.abort();

		await expect(result).resolves.toStrictEqual({ error: 'upload_failed', ok: false });
	});
});
