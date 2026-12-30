import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
	type AccessLevel,
	API_PATHS,
	createdResponseSchema,
	MAX_ATTACHMENT_BYTES,
	myTasksResponseSchema,
	projectDetailSchema,
	type TaskDetail,
	taskDetailSchema,
	type UploadTicket,
	uploadTicketSchema,
} from '@wegweiser/shared';
import { asc, eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import { sections, taskAttachments, taskEvents } from '#/db/schema';
import { createUsersRepository } from '#/db/users-repository';
import { FILE_STORAGE, type FileStorage, UPLOAD_VALIDITY_MS } from '#/storage/file-storage';
import { asOwner } from '#test/db-roles';
import { captureLogs } from '#test/logs';
import { createProject } from '#test/projects';
import { createTestApp, type TestApp } from '#test/test-app';
import { type Route, type SignedIn, answerOf, signedIn, write, writeRequest } from '#test/users';

const EVIL_ORIGIN = 'https://evil.example';
const NOW = new Date('2027-01-15T10:00:00.000Z');

const UNAUTHENTICATED = { body: { error: 'unauthenticated' }, status: 401 };
const FORBIDDEN = { body: { error: 'forbidden' }, status: 403 };
const NOT_FOUND = { body: { error: 'not_found' }, status: 404 };
const INVALID = { body: { error: 'invalid_request' }, status: 400 };
const ARCHIVED = { body: { error: 'project_archived' }, status: 409 };
const UPLOAD_FAILED = { body: { error: 'upload_failed' }, status: 400 };
const STORAGE_OFF = { body: { error: 'storage_off' }, status: 503 };

const CONTENT = Buffer.from('%PDF-1.7 Beispiel');
const FILE = { name: 'Angebot.pdf', size: CONTENT.length, type: 'application/pdf' };

interface Setup {
	readonly app: TestApp;
	/** Where the files are; empty without a storage. */
	readonly folder: string;
	/** Level `manage`. */
	readonly admin: SignedIn;
	/** Level `delete`. */
	readonly board: SignedIn;
	/** Level `write`. */
	readonly management: SignedIn;
	/** No access, until an exception gives it. */
	readonly staff: SignedIn;
	readonly id: string;
	readonly section: string;
	/** A task without files. */
	readonly task: string;
}

/** The time of the app under test; `NOW` again after each test. */
const time = { now: NOW };

const apps: TestApp[] = [];
const folders: string[] = [];
/**
 * @param setup - The app.
 * @param url - Where.
 * @param as - Who asks.
 * @returns The answer.
 */
async function get(setup: Setup, url: string, as: SignedIn): Promise<request.Response> {
	return request(setup.app.getHttpServer()).get(url).set('Cookie', as.cookie);
}

/**
 * A new task in the first section, or a sub-task.
 *
 * @param setup - The app, without its task.
 * @param name - The name.
 * @param parentId - The task of a sub-task.
 * @returns The new task's id.
 */
async function addTask(
	setup: Omit<Setup, 'task'>,
	name: string,
	parentId?: string,
): Promise<string> {
	const res = await write(setup.app, setup.management.cookie, [
		'post',
		`${API_PATHS.projects}/${setup.id}/tasks`,
	]).send(parentId === undefined ? { name, sectionId: setup.section } : { name, parentId });

	expect(res.status).toBe(201);

	return createdResponseSchema.parse(res.body).id;
}

/**
 * An app with four people, one project and one task, with a disk storage unless said otherwise.
 *
 * @param options - What differs.
 * @param options.storage - Whether files can be stored.
 * @returns The app, its people, project and task.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a literal
async function start({ storage = true } = {}): Promise<Setup> {
	const folder = storage ? await mkdtemp(path.join(tmpdir(), 'wegweiser-attachments-')) : '';
	if (storage) folders.push(folder);
	const app = await createTestApp({
		clock: { now: () => time.now },
		config: { fileStorageDir: storage ? folder : undefined },
	});
	apps.push(app);
	const admin = await signedIn(app);
	const board = await signedIn(app, { name: 'Erika Beispiel', roles: ['board'] });
	const management = await signedIn(app, {
		name: 'Hanna Verwaltung',
		roles: ['property_management'],
	});
	const staff = await signedIn(app, { name: 'Hugo Haus', roles: ['house_staff'] });
	const id = await createProject(app, admin.cookie, 'Dach');
	const [first] = await app
		.get<Db>(DB)
		.select({ id: sections.id })
		.from(sections)
		.where(eq(sections.projectId, id))
		.orderBy(asc(sections.position))
		.limit(1);
	const base = { admin, app, board, folder, id, management, section: first.id, staff };
	return { ...base, task: await addTask(base, 'Dachrinne') };
}

/**
 * The exception of the house staff, or none.
 *
 * @param setup - The app.
 * @param level - The exception of the house staff, or none.
 */
async function setException(setup: Setup, level: AccessLevel | null): Promise<void> {
	const res = await write(setup.app, setup.admin.cookie, [
		'put',
		`${API_PATHS.projects}/${setup.id}/rights`,
	]).send({
		people: level === null ? [] : [{ id: setup.staff.id, level }],
		roles: { board: 'delete', property_management: 'write' },
	});

	expect(res.status).toBe(204);
}
/**
 * @param setup - The app.
 */
async function archive(setup: Setup): Promise<void> {
	const res = await write(setup.app, setup.admin.cookie, [
		'post',
		`${API_PATHS.projects}/${setup.id}/archive`,
	]).send({});

	expect(res.status).toBe(204);
}

/**
 * @param setup - The app.
 * @param body - The request body.
 * @param as - Who sends it.
 * @param taskId - The task.
 * @returns The answer to an announced file.
 */
// oxlint-disable-next-line max-params -- what, who and where; all but the first are optional
async function announce(
	setup: Setup,
	body: object = FILE,
	as: SignedIn = setup.management,
	taskId: string = setup.task,
): Promise<request.Response> {
	return write(setup.app, as.cookie, ['post', `${API_PATHS.tasks}/${taskId}/attachments`]).send(
		body,
	);
}

/**
 * Announces a file, without sending it.
 *
 * @param setup - The app.
 * @param body - The request body.
 * @param as - Who sends it.
 * @param taskId - The task.
 * @returns Where to send the file.
 */
// oxlint-disable-next-line max-params -- what, who and where; all but the first are optional
async function ticketFor(
	setup: Setup,
	body: object = FILE,
	as: SignedIn = setup.management,
	taskId: string = setup.task,
): Promise<UploadTicket> {
	const res = await announce(setup, body, as, taskId);

	expect(res.status).toBe(201);

	return uploadTicketSchema.parse(res.body);
}

/**
 * Sends the bytes of an announced file.
 *
 * @param setup - The app.
 * @param ticket - Where to.
 * @param as - Who sends them.
 */
async function send(
	setup: Setup,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the schema's type
	ticket: UploadTicket,
	as: SignedIn = setup.management,
): Promise<void> {
	const res = await writeRequest(setup.app, 'put', ticket.upload.url)
		.set('Cookie', as.cookie)
		.set(ticket.upload.headers)
		.send(CONTENT);

	expect(res.status).toBe(204);
}
/**
 * @param setup - The app.
 * @param attachmentId - The attachment.
 * @param as - Who asks.
 * @returns The answer.
 */
async function confirm(
	setup: Setup,
	attachmentId: string,
	as: SignedIn = setup.management,
): Promise<request.Response> {
	return write(setup.app, as.cookie, ['post', `${API_PATHS.attachments}/${attachmentId}/confirm`]);
}

/**
 * Announces, sends and confirms a file, and answers its id.
 *
 * @param setup - The app.
 * @param name - The file's name.
 * @param as - Who attaches it.
 * @param taskId - The task.
 * @returns The new attachment's id.
 */
// oxlint-disable-next-line max-params -- what, who and where; all but the first are optional
async function attach(
	setup: Setup,
	name: string = FILE.name,
	as: SignedIn = setup.management,
	taskId: string = setup.task,
): Promise<string> {
	const ticket = await ticketFor(setup, { ...FILE, name }, as, taskId);
	await send(setup, ticket, as);

	await expect(confirm(setup, ticket.id, as)).resolves.toMatchObject({ status: 204 });

	return ticket.id;
}
/**
 * @param setup - The app.
 * @param attachmentId - The attachment.
 * @param as - Who asks.
 * @returns The request, to add headers to.
 */
function download(
	setup: Setup,
	attachmentId: string,
	as: SignedIn = setup.management,
): request.Test {
	return request(setup.app.getHttpServer())
		.get(`${API_PATHS.attachments}/${attachmentId}/file`)
		.set('Cookie', as.cookie);
}
/**
 * @param setup - The app.
 * @param attachmentId - The attachment.
 * @param as - Who asks.
 * @returns The answer.
 */
async function remove(
	setup: Setup,
	attachmentId: string,
	as: SignedIn = setup.management,
): Promise<request.Response> {
	return write(setup.app, as.cookie, ['delete', `${API_PATHS.attachments}/${attachmentId}`]);
}

/**
 * The task as the admin sees it.
 *
 * @param setup - The app.
 * @param taskId - The task.
 * @returns It as the admin sees it.
 */
async function detail(setup: Setup, taskId: string = setup.task): Promise<TaskDetail> {
	const res = await get(setup, `${API_PATHS.tasks}/${taskId}`, setup.admin);

	expect(res.status).toBe(200);

	return taskDetailSchema.parse(res.body);
}
/**
 * @param setup - The app.
 * @returns How many attachments are stored.
 */
async function rows(setup: Setup): Promise<number> {
	const found = await setup.app.get<Db>(DB).select().from(taskAttachments);
	return found.length;
}

/**
 * The names of the stored files.
 *
 * @param setup - The app.
 * @returns The names of the stored files.
 */
async function files(setup: Setup): Promise<string[]> {
	return readdir(path.join(setup.folder, 'attachments')).catch(() => []);
}
/**
 * @param setup - The app.
 * @returns What the history stores, oldest first.
 */
async function events(setup: Setup): Promise<{ data: unknown; kind: string }[]> {
	return setup.app
		.get<Db>(DB)
		.select({ data: taskEvents.data, kind: taskEvents.kind })
		.from(taskEvents)
		.orderBy(asc(taskEvents.id));
}

/**
 * @param setup - The app.
 * @returns The kinds of the history, oldest first.
 */
async function kinds(setup: Setup): Promise<string[]> {
	const stored = await events(setup);
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a row
	return stored.map((event) => event.kind);
}

/**
 * Lets the announced file arrive, unless nothing is to arrive.
 *
 * @param setup - The app.
 * @param ticket - Where to send it.
 * @param announced - The size the row is to claim, or null to send nothing.
 */
async function arrive(
	setup: Setup,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the schema's type
	ticket: UploadTicket,
	announced: number | null,
): Promise<void> {
	if (announced === null) return;
	await send(setup, ticket);
	// The upload itself refuses another size, so the row stands for a store that does not.
	await setup.app.get<Db>(DB).update(taskAttachments).set({ size: announced });
}

/**
 * Puts a row in by hand, for an app that has no storage to upload to.
 *
 * @param setup - The app.
 * @param confirmedAt - When it was confirmed, or null.
 * @returns The attachment's id.
 */
async function storedRow(
	setup: Setup,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a date
	confirmedAt: Date | null,
): Promise<string> {
	const [{ id }] = await setup.app
		.get<Db>(DB)
		.insert(taskAttachments)
		.values({
			confirmedAt,
			contentType: 'application/pdf',
			name: FILE.name,
			size: FILE.size,
			storageKey: `attachments/${randomUUID()}.pdf`,
			taskId: setup.task,
			uploaderId: setup.management.id,
		})
		.returning({ id: taskAttachments.id });
	return id;
}

/**
 * @param parties - How many are to meet.
 * @returns A function whose calls resolve only when that many have called it.
 */
function meetingOf(parties: number): () => Promise<void> {
	const gate = new EventTarget();
	const opened = once(gate, 'open');
	let missing = parties;
	return async () => {
		missing -= 1;
		if (missing === 0) gate.dispatchEvent(new Event('open'));
		await opened;
	};
}

/**
 * Runs something of its own before each answer of the storage's `stat`.
 *
 * @param setup - The app.
 * @param first - What to do.
 */
function beforeStat(setup: Setup, first: () => Promise<unknown>): void {
	const storage = setup.app.get<FileStorage>(FILE_STORAGE);
	const stat = storage.stat.bind(storage);
	vi.spyOn(storage, 'stat').mockImplementation(async (key) => {
		await first();
		return stat(key);
	});
}

/**
 * The three writes of attachments, with their bodies.
 *
 * @param setup - The app.
 * @param attachmentId - The attachment.
 * @returns The three writes of attachments, with their bodies.
 */
function writes(setup: Setup, attachmentId: string): readonly (readonly [Route, object])[] {
	return [
		[['post', `${API_PATHS.tasks}/${setup.task}/attachments`], FILE],
		[['post', `${API_PATHS.attachments}/${attachmentId}/confirm`], {}],
		[['delete', `${API_PATHS.attachments}/${attachmentId}`], {}],
	];
}

describe('attachment routes', () => {
	afterEach(async () => {
		time.now = NOW;
		vi.restoreAllMocks();
		await Promise.all(apps.splice(0).map(async (app) => app.close()));
		await Promise.all(
			folders.splice(0).map(async (folder) => rm(folder, { force: true, recursive: true })),
		);
	});

	it('refuses every route without a session, and every write from a foreign origin', async () => {
		const setup = await start();
		const id = await attach(setup);

		for (const [[method, url], body] of writes(setup, id)) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const anonymous = await writeRequest(setup.app, method, url).send(body);
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const foreign = await write(setup.app, setup.management.cookie, [method, url])
				.set('Origin', EVIL_ORIGIN)
				.send(body);

			expect(answerOf(anonymous)).toStrictEqual(UNAUTHENTICATED);
			expect(answerOf(foreign)).toStrictEqual(FORBIDDEN);
		}
		const anonymous = await request(setup.app.getHttpServer()).get(
			`${API_PATHS.attachments}/${id}/file`,
		);
		// A read needs no origin; without CORS headers no other site can read the answer.
		const foreign = await download(setup, id).set('Origin', EVIL_ORIGIN);

		expect(answerOf(anonymous)).toStrictEqual(UNAUTHENTICATED);
		expect(foreign.headers['access-control-allow-origin']).toBeUndefined();
		expect(foreign.headers['cross-origin-resource-policy']).toBe('same-origin');
		await expect(rows(setup)).resolves.toBe(1);
	});

	it('writes from the level write on and downloads from read on', async () => {
		const setup = await start();
		const id = await attach(setup);

		for (const [route, body] of writes(setup, id)) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await write(setup.app, setup.staff.cookie, route).send(body);

			expect(answerOf(res)).toStrictEqual(NOT_FOUND);
		}

		expect(answerOf(await download(setup, id, setup.staff))).toStrictEqual(NOT_FOUND);

		await setException(setup, 'comment');

		for (const [route, body] of writes(setup, id)) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await write(setup.app, setup.staff.cookie, route).send(body);

			expect(answerOf(res)).toStrictEqual(FORBIDDEN);
		}

		await setException(setup, 'read');

		await expect(download(setup, id, setup.staff)).resolves.toMatchObject({ status: 200 });

		await setException(setup, 'write');
		await attach(setup, 'Plan.pdf', setup.staff);

		await expect(rows(setup)).resolves.toBe(2);
	});

	it('refuses every write in an archived project, which keeps its downloads', async () => {
		const setup = await start();
		const id = await attach(setup);
		await archive(setup);

		for (const [route, body] of writes(setup, id)) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			const res = await write(setup.app, setup.management.cookie, route).send(body);

			expect(answerOf(res)).toStrictEqual(ARCHIVED);
		}

		await expect(download(setup, id)).resolves.toMatchObject({ status: 200 });
	});

	it('refuses other bodies, types and ids', async () => {
		const setup = await start();
		const bodies = [
			{},
			{ ...FILE, name: ' ' },
			{ ...FILE, name: 'setup.exe', type: '' },
			{ ...FILE, type: 'text/html' },
			{ ...FILE, size: 0 },
			{ ...FILE, size: MAX_ATTACHMENT_BYTES + 1 },
			{ ...FILE, key: 'attachments/x.pdf' },
		];

		for (const body of bodies) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			expect(answerOf(await announce(setup, body))).toStrictEqual(INVALID);
		}

		expect(answerOf(await announce(setup, FILE, setup.management, 'x'))).toStrictEqual(INVALID);
		expect(answerOf(await confirm(setup, 'x'))).toStrictEqual(INVALID);
		expect(answerOf(await download(setup, 'x'))).toStrictEqual(INVALID);
		expect(answerOf(await remove(setup, 'x'))).toStrictEqual(INVALID);

		await expect(rows(setup)).resolves.toBe(0);
	});

	it('answers 404 for unknown ids', async () => {
		const setup = await start();
		const unknown = randomUUID();

		expect(answerOf(await announce(setup, FILE, setup.management, unknown))).toStrictEqual(
			NOT_FOUND,
		);
		expect(answerOf(await confirm(setup, unknown))).toStrictEqual(NOT_FOUND);
		expect(answerOf(await download(setup, unknown))).toStrictEqual(NOT_FOUND);
		expect(answerOf(await remove(setup, unknown))).toStrictEqual(NOT_FOUND);
	});

	it('announces an upload of one hour with the type of the extension', async () => {
		const setup = await start();
		const spy = vi.spyOn(setup.app.get<FileStorage>(FILE_STORAGE), 'uploadTarget');

		const ticket = await ticketFor(setup, {
			name: ' Zahlen.CSV ',
			size: 5,
			type: 'application/vnd.ms-excel',
		});

		expect(ticket.upload.headers).toStrictEqual({ 'Content-Type': 'text/csv' });
		expect(spy.mock.calls[0][0]).toMatchObject({
			contentType: 'text/csv',
			size: 5,
			userId: setup.management.id,
			validUntil: new Date(NOW.getTime() + UPLOAD_VALIDITY_MS),
		});
		await expect(setup.app.get<Db>(DB).select().from(taskAttachments)).resolves.toMatchObject([
			{ confirmedAt: null, contentType: 'text/csv', createdAt: NOW, name: 'Zahlen.CSV' },
		]);
		expect(spy.mock.calls[0][0].key).toMatch(/^attachments\/[\da-f-]{36}\.csv$/u);
	});

	it('shows and serves no file before it is confirmed', async () => {
		const setup = await start();
		const ticket = await ticketFor(setup);
		await send(setup, ticket);

		expect(answerOf(await download(setup, ticket.id))).toStrictEqual(NOT_FOUND);
		await expect(detail(setup)).resolves.toMatchObject({
			attachmentCount: 0,
			attachments: [],
			attachmentsEnabled: true,
		});
		await expect(kinds(setup)).resolves.toStrictEqual(['created']);
	});

	it('lets only the uploader confirm, and records it once', async () => {
		const setup = await start();
		const ticket = await ticketFor(setup);
		await send(setup, ticket);

		expect(answerOf(await confirm(setup, ticket.id, setup.board))).toStrictEqual(FORBIDDEN);
		await expect(confirm(setup, ticket.id)).resolves.toMatchObject({ status: 204 });
		await expect(confirm(setup, ticket.id)).resolves.toMatchObject({ status: 204 });

		await expect(events(setup)).resolves.toStrictEqual([
			{ data: {}, kind: 'created' },
			{ data: { attachment: ticket.id }, kind: 'attachmentAdded' },
		]);
		await expect(detail(setup)).resolves.toMatchObject({
			attachmentCount: 1,
			attachments: [
				{
					createdAt: NOW.toISOString(),
					id: ticket.id,
					name: 'Angebot.pdf',
					size: CONTENT.length,
					uploader: { id: setup.management.id, name: 'Hanna Verwaltung' },
				},
			],
			history: [{ kind: 'created' }, { file: 'Angebot.pdf', kind: 'attachmentAdded' }],
		});
	});

	it.each([
		['nothing', null],
		['fewer bytes', CONTENT.length + 1],
		['more bytes', CONTENT.length - 1],
	])('removes file and row when %s arrived than announced', async (_case, announced) => {
		const setup = await start();
		const ticket = await ticketFor(setup);
		await arrive(setup, ticket, announced);

		expect(answerOf(await confirm(setup, ticket.id))).toStrictEqual(UPLOAD_FAILED);

		await expect(rows(setup)).resolves.toBe(0);
		await expect(files(setup)).resolves.toStrictEqual([]);
		await expect(kinds(setup)).resolves.toStrictEqual(['created']);
	});

	it('downloads the file as an attachment under its name', async () => {
		const setup = await start();
		const id = await attach(setup, 'Gebühren "2026" (1)\'.pdf');

		const res = await download(setup, id);

		expect(res.headers['content-type']).toBe('application/pdf');
		expect(res.headers['content-length']).toBe(String(CONTENT.length));
		// cspell:disable -- encoded umlauts
		expect(res.headers['content-disposition']).toBe(
			"attachment; filename=\"Geb_hren _2026_ (1)'.pdf\"; filename*=UTF-8''Geb%C3%BChren%20%222026%22%20%281%29%27.pdf",
		);
		// cspell:enable
		expect(res.headers).toMatchObject({
			'cache-control': 'no-store',
			'x-content-type-options': 'nosniff',
		});
		expect(answerOf(res)).toStrictEqual({ body: CONTENT, status: 200 });
	});

	it('answers 404 for a file that is gone from the storage', async () => {
		const setup = await start();
		const id = await attach(setup);
		await rm(path.join(setup.folder, 'attachments'), { recursive: true });

		expect(answerOf(await download(setup, id))).toStrictEqual(NOT_FOUND);
	});

	it('deletes a file from the database and the storage', async () => {
		const setup = await start();
		const id = await attach(setup);

		await expect(remove(setup, id, setup.board)).resolves.toMatchObject({ status: 204 });

		await expect(rows(setup)).resolves.toBe(0);
		await expect(files(setup)).resolves.toStrictEqual([]);
		expect(answerOf(await remove(setup, id))).toStrictEqual(NOT_FOUND);
	});

	it('keeps no name of a deleted file in the history, and shows none', async () => {
		const setup = await start();
		const id = await attach(setup, 'Vertraulich.pdf');
		await remove(setup, id, setup.board);

		await expect(events(setup)).resolves.toStrictEqual([
			{ data: {}, kind: 'created' },
			{ data: { attachment: id }, kind: 'attachmentAdded' },
			{ data: { attachment: id }, kind: 'attachmentRemoved' },
		]);

		const { history } = await detail(setup);

		expect(history).toMatchObject([
			{ kind: 'created' },
			{ file: null, kind: 'attachmentAdded' },
			{ actor: { id: setup.board.id }, file: null, kind: 'attachmentRemoved' },
		]);
		expect(history[0]).not.toHaveProperty('file');
	});

	it('records nothing when an upload that was never confirmed is deleted', async () => {
		const setup = await start();
		const ticket = await ticketFor(setup);
		await send(setup, ticket);

		await expect(remove(setup, ticket.id)).resolves.toMatchObject({ status: 204 });

		await expect(rows(setup)).resolves.toBe(0);
		await expect(files(setup)).resolves.toStrictEqual([]);
		await expect(kinds(setup)).resolves.toStrictEqual(['created']);
	});

	it('logs a file it cannot remove, and answers as if it had', async () => {
		const setup = await start();
		const id = await attach(setup);
		const logs = captureLogs();
		vi.spyOn(setup.app.get<FileStorage>(FILE_STORAGE), 'remove').mockRejectedValue(
			new Error('secret path'),
		);

		await expect(remove(setup, id)).resolves.toMatchObject({ status: 204 });

		await expect(rows(setup)).resolves.toBe(0);
		expect(logs()).toContain('Removing attachment files failed');
		expect(logs()).not.toContain('secret path');
	});

	it('counts confirmed files in the project, the task and my tasks', async () => {
		const setup = await start();
		const child = await addTask(setup, 'Laub', setup.task);
		await attach(setup);
		// Later, so that "oldest first" decides the order.
		time.now = new Date(NOW.getTime() + 60_000);
		await attach(setup, 'Plan.pdf');
		await attach(setup, 'Foto.pdf', setup.management, child);
		await ticketFor(setup);
		await write(setup.app, setup.management.cookie, [
			'patch',
			`${API_PATHS.tasks}/${setup.task}`,
		]).send({ responsible: [{ kind: 'role', role: 'property_management' }] });

		const project = await get(setup, `${API_PATHS.projects}/${setup.id}`, setup.admin);
		const mine = await get(setup, API_PATHS.myTasks, setup.management);

		expect(projectDetailSchema.parse(project.body).tasks).toMatchObject([{ attachmentCount: 2 }]);
		await expect(detail(setup)).resolves.toMatchObject({
			attachmentCount: 2,
			attachments: [{ name: 'Angebot.pdf' }, { name: 'Plan.pdf' }],
			children: [{ attachmentCount: 1, id: child }],
		});
		expect(myTasksResponseSchema.parse(mine.body).tasks).toMatchObject([{ attachmentCount: 2 }]);
	});

	it('removes the files of a deleted task and its sub-tasks, and copies none', async () => {
		const setup = await start();
		const child = await addTask(setup, 'Laub', setup.task);
		const other = await addTask(setup, 'Fenster');
		await attach(setup);
		await attach(setup, 'Foto.pdf', setup.management, child);
		await attach(setup, 'Bleibt.pdf', setup.management, other);
		const unconfirmed = await ticketFor(setup);
		await send(setup, unconfirmed);

		const copy = await write(setup.app, setup.management.cookie, [
			'post',
			`${API_PATHS.tasks}/${setup.task}/duplicate`,
		]).send({ sectionId: setup.section });
		const copied = await detail(setup, createdResponseSchema.parse(copy.body).id);

		expect(copied).toMatchObject({ attachments: [], children: [{ attachmentCount: 0 }] });
		await expect(files(setup)).resolves.toHaveLength(4);

		await expect(
			write(setup.app, setup.board.cookie, ['delete', `${API_PATHS.tasks}/${setup.task}`]),
		).resolves.toMatchObject({ status: 204 });

		await expect(rows(setup)).resolves.toBe(1);
		await expect(files(setup)).resolves.toHaveLength(1);
	});

	it('keeps the file of an anonymized person without their name', async () => {
		const setup = await start();
		await attach(setup, FILE.name, setup.board);
		const users = createUsersRepository(setup.app.get<Db>(DB));
		await users.setDeactivated(setup.board.id, new Date());
		await users.anonymize(setup.board.id, new Date());

		const { attachments } = await detail(setup);

		expect(attachments).toMatchObject([{ uploader: { id: setup.board.id, name: null } }]);
	});

	it('takes no file without a storage', async () => {
		const setup = await start({ storage: false });

		expect(answerOf(await announce(setup))).toStrictEqual(STORAGE_OFF);
		expect(answerOf(await announce(setup, FILE, setup.staff))).toStrictEqual(NOT_FOUND);
		await expect(rows(setup)).resolves.toBe(0);
		await expect(detail(setup)).resolves.toMatchObject({ attachmentsEnabled: false });
	});

	// The storage may be a service on the network: the project must not stay locked meanwhile. A
	// query inside the lock would never answer here, as the test database has one connection.
	it('asks the storage while no transaction is open', async () => {
		const setup = await start();
		const ticket = await ticketFor(setup);
		await send(setup, ticket);
		beforeStat(setup, async () => rows(setup));

		await expect(confirm(setup, ticket.id)).resolves.toMatchObject({ status: 204 });
	});

	it('records one entry for two confirms at once', async () => {
		const setup = await start();
		const ticket = await ticketFor(setup);
		await send(setup, ticket);
		// Both have seen the file unconfirmed before either goes on.
		beforeStat(setup, meetingOf(2));

		const answers = await Promise.all([confirm(setup, ticket.id), confirm(setup, ticket.id)]);

		expect(answers).toMatchObject([{ status: 204 }, { status: 204 }]);
		await expect(kinds(setup)).resolves.toStrictEqual(['created', 'attachmentAdded']);
	});

	it('checks the rights again after it asked the storage', async () => {
		const setup = await start();
		const ticket = await ticketFor(setup);
		await send(setup, ticket);
		beforeStat(setup, async () => archive(setup));

		expect(answerOf(await confirm(setup, ticket.id))).toStrictEqual(ARCHIVED);
		await expect(kinds(setup)).resolves.toStrictEqual(['created']);
	});

	// The daily cleanup of abandoned uploads takes no project lock. A trigger that skips the update
	// stands for a row that it removed between the last read and the write.
	it('refuses a confirm whose row is gone at the write, and records nothing', async () => {
		const setup = await start();
		const ticket = await ticketFor(setup);
		await send(setup, ticket);
		const db = setup.app.get<Db>(DB);
		await asOwner(db, async () => {
			await db.execute(
				sql`create function skip_row() returns trigger language plpgsql as 'begin return null; end'`,
			);
			await db.execute(
				sql`create trigger skip_row before update on task_attachments for each row execute function skip_row()`,
			);
		});

		await expect(confirm(setup, ticket.id).then(answerOf)).resolves.toStrictEqual(NOT_FOUND);
		await expect(kinds(setup)).resolves.not.toContain('attachmentAdded');
	});

	it('keeps row and file when the storage fails to answer, so a retry works', async () => {
		const setup = await start();
		const ticket = await ticketFor(setup);
		await send(setup, ticket);
		captureLogs();
		vi.spyOn(setup.app.get<FileStorage>(FILE_STORAGE), 'stat').mockRejectedValueOnce(
			new Error('unreachable'),
		);

		await expect(confirm(setup, ticket.id)).resolves.toMatchObject({ status: 500 });
		await expect(rows(setup)).resolves.toBe(1);
		await expect(files(setup)).resolves.toHaveLength(1);
		await expect(confirm(setup, ticket.id)).resolves.toMatchObject({ status: 204 });
	});

	it('keeps the row of a confirm without a storage, and serves nothing', async () => {
		const setup = await start({ storage: false });
		const announced = await storedRow(setup, null);
		const confirmed = await storedRow(setup, NOW);

		expect(answerOf(await confirm(setup, announced))).toStrictEqual(STORAGE_OFF);
		expect(answerOf(await download(setup, confirmed))).toStrictEqual(NOT_FOUND);
		await expect(rows(setup)).resolves.toBe(2);
	});

	it('deletes a row without a storage, and logs how many files stay', async () => {
		const setup = await start({ storage: false });
		const id = await storedRow(setup, NOW);
		const logs = captureLogs();

		await expect(remove(setup, id)).resolves.toMatchObject({ status: 204 });

		await expect(rows(setup)).resolves.toBe(0);
		expect(logs()).toContain('No file storage: 1 attachment file(s) not removed');
	});
});
