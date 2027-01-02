/* oxlint-disable typescript/prefer-readonly-parameter-types -- answers and rows are mutable types */
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
	MAX_ATTACHMENT_BYTES,
	type MaintenanceDetail,
	type Role,
	type UploadTicket,
	maintenanceListResponseSchema,
	uploadTicketSchema,
} from '@wegweiser/shared';
import { asc, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { maintenanceEvents, maintenanceFiles } from '#/db/schema';
import { FILE_STORAGE, type FileStorage, UPLOAD_VALIDITY_MS } from '#/storage/file-storage';
import { asOwner } from '#test/db-roles';
import { captureLogs } from '#test/logs';
import {
	MAINTENANCE,
	NOW,
	type Setup,
	change,
	create,
	get,
	read,
	send,
	startMaintenance,
} from '#test/maintenance';
import { EXECUTION, createWithDate, dateOf, doneInOctober, kindsOf } from '#test/maintenance-dates';
import type { TestApp } from '#test/test-app';
import { type Route, type SignedIn, answerOf, signedIn, write, writeRequest } from '#test/users';

const EVIL_ORIGIN = 'https://evil.example';

const UNAUTHENTICATED = { body: { error: 'unauthenticated' }, status: 401 };
const FORBIDDEN = { body: { error: 'forbidden' }, status: 403 };
const NOT_FOUND = { body: { error: 'not_found' }, status: 404 };
const INVALID = { body: { error: 'invalid_request' }, status: 400 };
const NOT_DONE = { body: { error: 'maintenance_date_closed' }, status: 409 };
const UPLOAD_FAILED = { body: { error: 'upload_failed' }, status: 400 };
const STORAGE_OFF = { body: { error: 'storage_off' }, status: 503 };

const CONTENT = Buffer.from('%PDF-1.7 Beispiel');
const FILE = { name: 'Bericht.pdf', size: CONTENT.length, type: 'application/pdf' };

/** The app with a disk storage and an entry whose date of March 2027 was done. */
interface FilesSetup extends Setup {
	/** Where the files are; empty without a storage. */
	readonly folder: string;
	readonly entryId: string;
	/** The date that was done. */
	readonly dateId: string;
	/** Another board member. */
	readonly other: SignedIn;
}

/**
 * @param setup - The app.
 * @param as - Who sends the requests.
 * @returns The app for that person.
 */
function asPerson(setup: FilesSetup, as: SignedIn): FilesSetup {
	return { ...setup, board: as };
}

/**
 * Creates an entry and records its first date as done.
 *
 * @param setup - The app.
 * @returns The entry and the date.
 */
async function addDone(setup: Setup): Promise<{ dateId: string; entryId: string }> {
	const { dateId, id } = await createWithDate(setup);
	await change(setup, ['post', `/dates/${dateId}/done`], {
		...EXECUTION,
		next: '2027-06-30',
		revision: 1,
	});
	return { dateId, entryId: id };
}

/**
 * @param setup - The app.
 * @param body - The file.
 * @param dateId - The date.
 * @returns The answer to an announced file.
 */
async function announce(
	setup: FilesSetup,
	body: object = FILE,
	dateId: string = setup.dateId,
): Promise<request.Response> {
	return send(setup, ['post', `/dates/${dateId}/files`], body);
}

/**
 * @param setup - The app.
 * @param name - The file's name.
 * @param dateId - The date.
 * @returns Where to send the announced file.
 */
async function ticketFor(
	setup: FilesSetup,
	name: string = FILE.name,
	dateId: string = setup.dateId,
): Promise<UploadTicket> {
	const res = await announce(setup, { ...FILE, name }, dateId);

	expect(res.status).toBe(201);

	return uploadTicketSchema.parse(res.body);
}

/**
 * Sends the bytes of an announced file.
 *
 * @param setup - The app.
 * @param ticket - Where to.
 */
async function upload(setup: FilesSetup, ticket: UploadTicket): Promise<void> {
	const res = await writeRequest(setup.app, 'put', ticket.upload.url)
		.set('Cookie', setup.board.cookie)
		.set(ticket.upload.headers)
		.send(CONTENT);

	expect(res.status).toBe(204);
}

/**
 * @param setup - The app.
 * @param fileId - The file.
 * @returns The answer.
 */
async function confirm(setup: FilesSetup, fileId: string): Promise<request.Response> {
	return send(setup, ['post', `/files/${fileId}/confirm`], {});
}

/**
 * Announces, sends and confirms a file.
 *
 * @param setup - The app.
 * @param name - The file's name.
 * @param dateId - The date.
 * @returns The new file's id.
 */
async function attach(
	setup: FilesSetup,
	name: string = FILE.name,
	dateId: string = setup.dateId,
): Promise<string> {
	const ticket = await ticketFor(setup, name, dateId);
	await upload(setup, ticket);

	await expect(confirm(setup, ticket.id)).resolves.toMatchObject({ status: 204 });

	return ticket.id;
}

/**
 * @param setup - The app.
 * @param fileId - The file.
 * @returns The answer.
 */
async function download(setup: FilesSetup, fileId: string): Promise<request.Response> {
	return get(setup, `/files/${fileId}/file`);
}

/**
 * @param setup - The app.
 * @param fileId - The file.
 * @returns The answer.
 */
async function remove(setup: FilesSetup, fileId: string): Promise<request.Response> {
	return send(setup, ['delete', `/files/${fileId}`], {});
}

/**
 * @param setup - The app.
 * @param dateId - The date that was done.
 * @param revision - The revision the change is based on.
 * @returns The entry with that date open again.
 */
async function reopen(
	setup: FilesSetup,
	dateId: string,
	revision: number,
): Promise<MaintenanceDetail> {
	return change(setup, ['post', `/dates/${dateId}/reopen`], { revision });
}

/**
 * @param setup - The app.
 * @returns How many rows there are.
 */
async function rows(setup: FilesSetup): Promise<number> {
	return setup.db.$count(maintenanceFiles);
}

/**
 * @param setup - The app.
 * @returns The names of the stored files.
 */
async function stored(setup: FilesSetup): Promise<string[]> {
	return readdir(path.join(setup.folder, 'attachments')).catch(() => []);
}

/**
 * @param setup - The app.
 * @returns What the history stores about files, oldest first.
 */
async function fileEvents(
	setup: FilesSetup,
): Promise<{ data: unknown; dateId: string | null; kind: string }[]> {
	const events = await setup.db
		.select({
			data: maintenanceEvents.data,
			dateId: maintenanceEvents.dateId,
			kind: maintenanceEvents.kind,
		})
		.from(maintenanceEvents)
		.orderBy(asc(maintenanceEvents.id));
	return events.filter(({ kind }) => kind.startsWith('file_'));
}

/**
 * @param setup - The app.
 * @returns The app's storage.
 */
function storageOf(setup: FilesSetup): FileStorage {
	return setup.app.get<FileStorage>(FILE_STORAGE);
}

/**
 * Lets the announced file arrive, unless nothing is to arrive.
 *
 * @param setup - The app.
 * @param ticket - Where to send it.
 * @param size - The size the row is to claim, or null to send nothing.
 */
async function arrive(setup: FilesSetup, ticket: UploadTicket, size: number | null): Promise<void> {
	if (size === null) return;
	await upload(setup, ticket);
	// The upload itself refuses another size, so the row stands for a store that does not.
	await setup.db.update(maintenanceFiles).set({ size });
}

/**
 * Runs something of its own before each answer of the storage's `stat`.
 *
 * @param setup - The app.
 * @param first - What to do.
 */
function beforeStat(setup: FilesSetup, first: () => Promise<unknown>): void {
	const storage = storageOf(setup);
	const stat = storage.stat.bind(storage);
	vi.spyOn(storage, 'stat').mockImplementation(async (key) => {
		await first();
		return stat(key);
	});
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
 * @param dateId - A date.
 * @param fileId - A file.
 * @returns The three writes of files, with their bodies.
 */
function writes(dateId: string, fileId: string): readonly (readonly [Route, object])[] {
	return [
		[['post', `/dates/${dateId}/files`], FILE],
		[['post', `/files/${fileId}/confirm`], {}],
		[['delete', `/files/${fileId}`], {}],
	];
}

describe('the files of the maintenance api', () => {
	let app: TestApp | undefined;
	const folders: string[] = [];

	async function start({ storage = true } = {}): Promise<FilesSetup> {
		const folder = storage ? await mkdtemp(path.join(tmpdir(), 'wegweiser-maintenance-')) : '';
		if (storage) folders.push(folder);
		const setup = await startMaintenance({ fileStorageDir: storage ? folder : undefined });
		({ app } = setup);
		const other = await signedIn(setup.app, { name: 'Max Muster', roles: ['board'] });
		return { ...setup, ...(await addDone(setup)), folder, other };
	}

	afterEach(async () => {
		vi.restoreAllMocks();
		await app?.close();
		app = undefined;
		await Promise.all(
			folders.splice(0).map(async (folder) => rm(folder, { force: true, recursive: true })),
		);
	});

	describe('their protection', () => {
		it('refuses every route without a session, and every write from a foreign origin', async () => {
			const setup = await start();
			const id = await attach(setup);

			for (const [[method, route], body] of writes(setup.dateId, id)) {
				const url = `${MAINTENANCE}${route}`;
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const anonymous = await writeRequest(setup.app, method, url).send(body);
				// oxlint-disable-next-line no-await-in-loop -- one after another
				const foreign = await write(setup.app, setup.board.cookie, [method, url])
					.set('Origin', EVIL_ORIGIN)
					.send(body);

				expect(answerOf(anonymous)).toStrictEqual(UNAUTHENTICATED);
				expect(answerOf(foreign)).toStrictEqual(FORBIDDEN);
			}
			const anonymous = await request(setup.app.getHttpServer()).get(
				`${MAINTENANCE}/files/${id}/file`,
			);

			expect(answerOf(anonymous)).toStrictEqual(UNAUTHENTICATED);
			await expect(rows(setup)).resolves.toBe(1);
		});

		it.each<[string, Role]>([
			['an admin', 'admin'],
			['the property management', 'property_management'],
			['the house staff', 'house_staff'],
		])('refuses %s without the role Beirat on every route', async (_case, role) => {
			const setup = await start();
			const id = await attach(setup);
			const person = asPerson(setup, await signedIn(setup.app, { roles: [role] }));

			for (const [route, body] of writes(setup.dateId, id)) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await send(person, route, body))).toStrictEqual(FORBIDDEN);
			}

			expect(answerOf(await download(person, id))).toStrictEqual(FORBIDDEN);
			await expect(rows(setup)).resolves.toBe(1);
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
				{ ...FILE, revision: 2 },
			];

			for (const body of bodies) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await announce(setup, body))).toStrictEqual(INVALID);
			}
			for (const [route, body] of writes('x', 'x')) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await send(setup, route, body))).toStrictEqual(INVALID);
			}

			expect(answerOf(await download(setup, 'x'))).toStrictEqual(INVALID);
			await expect(rows(setup)).resolves.toBe(0);
		});

		it('answers 404 for unknown ids', async () => {
			const setup = await start();

			for (const [route, body] of writes(randomUUID(), randomUUID())) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await send(setup, route, body))).toStrictEqual(NOT_FOUND);
			}

			const unknown = randomUUID();

			expect(answerOf(await download(setup, unknown))).toStrictEqual(NOT_FOUND);
		});

		it('lets only the uploader confirm', async () => {
			const setup = await start();
			const ticket = await ticketFor(setup);
			await upload(setup, ticket);
			const other = asPerson(setup, setup.other);

			expect(answerOf(await confirm(other, ticket.id))).toStrictEqual(FORBIDDEN);
			await expect(fileEvents(setup)).resolves.toStrictEqual([]);
			await expect(confirm(setup, ticket.id)).resolves.toMatchObject({ status: 204 });
		});

		it('names a file in no log and no error when a write fails', async () => {
			const setup = await start();
			const logs = captureLogs();
			vi.spyOn(storageOf(setup), 'uploadTarget').mockRejectedValue(new Error('Vertraulich.pdf'));

			const res = await announce(setup, { ...FILE, name: 'Vertraulich.pdf' });

			expect(res.status).toBe(500);
			expect(JSON.stringify(res.body)).not.toContain('Vertraulich');
			expect(logs()).not.toContain('Vertraulich');
		});
	});

	describe('adding', () => {
		it('announces an upload of one hour with the type of the extension', async () => {
			const setup = await start();
			const spy = vi.spyOn(storageOf(setup), 'uploadTarget');

			const res = await announce(setup, {
				name: ' Zahlen.CSV ',
				size: 5,
				type: 'application/vnd.ms-excel',
			});
			const [[target]] = spy.mock.calls;

			expect(uploadTicketSchema.parse(res.body).upload.headers).toStrictEqual({
				'Content-Type': 'text/csv',
			});
			expect(target).toMatchObject({
				contentType: 'text/csv',
				size: 5,
				userId: setup.board.id,
				validUntil: new Date(NOW.getTime() + UPLOAD_VALIDITY_MS),
			});
			expect(target.key).toMatch(/^attachments\/[\da-f-]{36}\.csv$/u);
			await expect(setup.db.select().from(maintenanceFiles)).resolves.toMatchObject([
				{
					confirmedAt: null,
					contentType: 'text/csv',
					createdAt: NOW,
					dateId: setup.dateId,
					name: 'Zahlen.CSV',
					storageKey: target.key,
				},
			]);
		});

		it('shows and serves no file before it is confirmed', async () => {
			const setup = await start();
			const ticket = await ticketFor(setup);
			await upload(setup, ticket);

			expect(answerOf(await download(setup, ticket.id))).toStrictEqual(NOT_FOUND);

			const entry = await read(setup, setup.entryId);

			expect(entry.filesEnabled).toBe(true);
			expect(dateOf(entry, '2027-03-31').files).toStrictEqual([]);
			expect(kindsOf(entry)).toStrictEqual(['done', 'created']);
		});

		it('shows a confirmed file and keeps the revision', async () => {
			const setup = await start();
			const before = await read(setup, setup.entryId);
			const id = await attach(setup);

			const entry = await read(setup, setup.entryId);

			expect(entry.revision).toBe(before.revision);
			expect(dateOf(entry, '2027-03-31').files).toStrictEqual([
				{
					createdAt: NOW.toISOString(),
					id,
					name: 'Bericht.pdf',
					size: CONTENT.length,
					uploader: { active: true, id: setup.board.id, name: 'Erika Beispiel' },
				},
			]);
		});

		it('records a confirmed file once', async () => {
			const setup = await start();
			const id = await attach(setup);
			await confirm(setup, id);

			const entry = await read(setup, setup.entryId);

			expect(kindsOf(entry)).toStrictEqual(['file_added', 'done', 'created']);
			expect(entry.history[0]).toMatchObject({
				actor: { id: setup.board.id },
				date: '2027-03-31',
				fields: [],
				file: 'Bericht.pdf',
			});
			expect(entry.history[1]).not.toHaveProperty('file');
			await expect(fileEvents(setup)).resolves.toStrictEqual([
				{ data: { due: '2027-03-31', file: id }, dateId: setup.dateId, kind: 'file_added' },
			]);
		});

		it('confirms an upload although the entry has changed meanwhile', async () => {
			const setup = await start();
			const ticket = await ticketFor(setup);
			await upload(setup, ticket);
			await change(setup, ['put', `/dates/${setup.dateId}/report`], { revision: 2, seen: true });

			await expect(confirm(setup, ticket.id)).resolves.toMatchObject({ status: 204 });
		});

		it('takes files only for a date that was done', async () => {
			const setup = await start();
			const { dates } = await read(setup, setup.entryId);
			const open = dates.find(({ state }) => state === 'open');

			expect(answerOf(await announce(setup, FILE, open?.id))).toStrictEqual(NOT_DONE);

			const { entry } = await doneInOctober(setup);
			const skipped = dateOf(entry, '2027-06-30');
			const dropped = await createWithDate(setup);
			await change(setup, ['post', `/dates/${dropped.dateId}/drop`], {
				next: '2027-12-31',
				reason: 'Anlage außer Betrieb',
				revision: 1,
			});

			expect(skipped.state).toBe('not_done');
			expect(answerOf(await announce(setup, FILE, skipped.id))).toStrictEqual(NOT_DONE);
			expect(answerOf(await announce(setup, FILE, dropped.dateId))).toStrictEqual(NOT_DONE);
			await expect(rows(setup)).resolves.toBe(0);
		});

		it('takes files for an execution from before, in an ended entry too', async () => {
			const setup = await start();
			const id = await create(setup);
			await change(setup, ['post', `/${id}/end`], { revision: 1 });
			const { dates } = await change(setup, ['post', `/${id}/past`], {
				...EXECUTION,
				doneOn: '2025-05-05',
				revision: 2,
			});
			await attach(setup, 'Protokoll.pdf', dates[0].id);

			await expect(read(setup, id)).resolves.toMatchObject({
				dates: [{ files: [{ name: 'Protokoll.pdf' }] }],
			});
		});

		it.each([
			['nothing', null],
			['fewer bytes', CONTENT.length + 1],
			['more bytes', CONTENT.length - 1],
		])('removes file and row when %s arrived than announced', async (_case, size) => {
			const setup = await start();
			const ticket = await ticketFor(setup);
			await arrive(setup, ticket, size);

			expect(answerOf(await confirm(setup, ticket.id))).toStrictEqual(UPLOAD_FAILED);
			await expect(rows(setup)).resolves.toBe(0);
			await expect(stored(setup)).resolves.toStrictEqual([]);
			await expect(fileEvents(setup)).resolves.toStrictEqual([]);
		});

		// The test database has one connection: a query inside an open transaction would never answer.
		it('asks the storage while no transaction is open', async () => {
			const setup = await start();
			const ticket = await ticketFor(setup);
			await upload(setup, ticket);
			beforeStat(setup, async () => rows(setup));

			await expect(confirm(setup, ticket.id)).resolves.toMatchObject({ status: 204 });
		});

		it('records one entry for two confirms at once', async () => {
			const setup = await start();
			const ticket = await ticketFor(setup);
			await upload(setup, ticket);
			// Both have seen the file unconfirmed before either goes on.
			beforeStat(setup, meetingOf(2));

			const answers = await Promise.all([confirm(setup, ticket.id), confirm(setup, ticket.id)]);

			expect(answers).toMatchObject([{ status: 204 }, { status: 204 }]);
			await expect(fileEvents(setup)).resolves.toHaveLength(1);
		});

		it('refuses a confirm when the date was reopened while the storage answered', async () => {
			const setup = await start();
			const ticket = await ticketFor(setup);
			await upload(setup, ticket);
			beforeStat(setup, async () => reopen(setup, setup.dateId, 2));

			expect(answerOf(await confirm(setup, ticket.id))).toStrictEqual(NOT_FOUND);
			await expect(rows(setup)).resolves.toBe(0);
			await expect(stored(setup)).resolves.toStrictEqual([]);
			await expect(fileEvents(setup)).resolves.toStrictEqual([]);
		});

		// The daily cleanup of abandoned uploads does not lock the entry. A trigger that skips the
		// update stands for a row that it removed between the last read and the write.
		it('refuses a confirm whose row is gone at the write, and records nothing', async () => {
			const setup = await start();
			const ticket = await ticketFor(setup);
			await upload(setup, ticket);
			await asOwner(setup.db, async () => {
				await setup.db.execute(
					sql`create function skip_row() returns trigger language plpgsql as 'begin return null; end'`,
				);
				await setup.db.execute(
					sql`create trigger skip_row before update on maintenance_files for each row execute function skip_row()`,
				);
			});

			expect(answerOf(await confirm(setup, ticket.id))).toStrictEqual(NOT_FOUND);
			await expect(fileEvents(setup)).resolves.toStrictEqual([]);
		});
	});

	describe('reading', () => {
		it('shows the files of every date with it, oldest first, and none in the list', async () => {
			const setup = await start();
			const first = await attach(setup, 'Zeichnung.pdf');
			setup.setTime('2027-01-11T09:00:00.000Z');
			const second = await attach(asPerson(setup, setup.other), 'Anhang.pdf');
			const { dates } = await change(setup, ['post', `/${setup.entryId}/past`], {
				...EXECUTION,
				doneOn: '2026-05-05',
				revision: 2,
			});
			const past = dateOf({ dates }, '2026-05-05').id;
			const third = await attach(setup, 'Protokoll.pdf', past);
			const elsewhere = await addDone(setup);
			await attach(setup, 'Fremd.pdf', elsewhere.dateId);

			const entry = await read(setup, setup.entryId);
			const answer = await get(setup);
			const list = maintenanceListResponseSchema.parse(answer.body);

			expect(entry.dates.map(({ files }) => files.map(({ id }) => id))).toStrictEqual([
				[],
				[first, second],
				[third],
			]);
			expect(
				list.entries.flatMap((listed) => listed.dates.flatMap(({ files }) => files)),
			).toStrictEqual([]);
		});

		it('answers the files after a change of the date too, and compares dates without them', async () => {
			const setup = await start();
			const id = await attach(setup);
			const before = await read(setup, setup.entryId);

			const entry = await change(setup, ['put', `/dates/${setup.dateId}/record`], {
				...EXECUTION,
				revision: 2,
			});

			expect(dateOf(entry, '2027-03-31').files).toMatchObject([{ id }]);
			expect(entry.history).toStrictEqual(before.history);
		});

		it('downloads the file as an attachment under its name', async () => {
			const setup = await start();
			const id = await attach(setup, 'Prüfbericht.pdf');

			const res = await download(asPerson(setup, setup.other), id);

			expect(answerOf(res)).toStrictEqual({ body: CONTENT, status: 200 });
			expect(res.headers).toMatchObject({
				'cache-control': 'no-store',
				// cspell:disable-next-line -- an encoded umlaut
				'content-disposition': `attachment; filename="Pr_fbericht.pdf"; filename*=UTF-8''Pr%C3%BCfbericht.pdf`,
				'content-length': String(CONTENT.length),
				'content-type': 'application/pdf',
				'x-content-type-options': 'nosniff',
			});
		});

		it('answers 404 for a file that is gone from the storage', async () => {
			const setup = await start();
			const id = await attach(setup);
			await rm(path.join(setup.folder, 'attachments'), { recursive: true });

			expect(answerOf(await download(setup, id))).toStrictEqual(NOT_FOUND);
		});
	});

	describe('removing', () => {
		it('deletes row and file, by any board member', async () => {
			const setup = await start();
			const id = await attach(setup);

			await expect(remove(asPerson(setup, setup.other), id)).resolves.toMatchObject({
				status: 204,
			});

			await expect(rows(setup)).resolves.toBe(0);
			await expect(stored(setup)).resolves.toStrictEqual([]);
			expect(answerOf(await remove(setup, id))).toStrictEqual(NOT_FOUND);
		});

		it('keeps no name of a deleted file in the history, and the revision', async () => {
			const setup = await start();
			const id = await attach(setup, 'Vertraulich.pdf');
			await remove(asPerson(setup, setup.other), id);
			const data = { due: '2027-03-31', file: id };
			const { dateId } = setup;

			await expect(fileEvents(setup)).resolves.toStrictEqual([
				{ data, dateId, kind: 'file_added' },
				{ data, dateId, kind: 'file_removed' },
			]);

			const entry = await read(setup, setup.entryId);

			expect(entry.revision).toBe(2);
			expect(entry.history).toMatchObject([
				{ actor: { id: setup.other.id }, file: null, kind: 'file_removed' },
				{ actor: { id: setup.board.id }, file: null, kind: 'file_added' },
				{ kind: 'done' },
				{ kind: 'created' },
			]);
		});

		it('records nothing when an upload that was never confirmed is deleted', async () => {
			const setup = await start();
			const ticket = await ticketFor(setup);
			await upload(setup, ticket);

			await expect(remove(setup, ticket.id)).resolves.toMatchObject({ status: 204 });
			await expect(rows(setup)).resolves.toBe(0);
			await expect(stored(setup)).resolves.toStrictEqual([]);
			await expect(fileEvents(setup)).resolves.toStrictEqual([]);
		});

		it('removes the files of a reopened date, unconfirmed ones too, and no others', async () => {
			const setup = await start();
			await attach(setup);
			await upload(setup, await ticketFor(setup));
			const elsewhere = await addDone(setup);
			const kept = await attach(setup, 'Bleibt.pdf', elsewhere.dateId);

			const entry = await reopen(setup, setup.dateId, 2);

			expect(entry.dates).toMatchObject([{ files: [], id: setup.dateId, state: 'open' }]);
			expect(entry.history).toMatchObject([
				{ kind: 'reopened' },
				{ file: null, kind: 'file_added' },
				{ kind: 'done' },
				{ kind: 'created' },
			]);
			await expect(
				setup.db.select({ id: maintenanceFiles.id }).from(maintenanceFiles),
			).resolves.toStrictEqual([{ id: kept }]);
			await expect(stored(setup)).resolves.toHaveLength(1);
		});

		it('keeps the files when a date cannot be reopened', async () => {
			const setup = await start();
			await attach(setup);

			const res = await send(setup, ['post', `/dates/${setup.dateId}/reopen`], { revision: 1 });

			expect(res.status).toBe(409);
			await expect(rows(setup)).resolves.toBe(1);
			await expect(stored(setup)).resolves.toHaveLength(1);
		});

		it('logs a file it cannot remove, and reopens the date all the same', async () => {
			const setup = await start();
			await attach(setup);
			const logs = captureLogs();
			vi.spyOn(storageOf(setup), 'remove').mockRejectedValue(new Error('secret path'));

			await reopen(setup, setup.dateId, 2);

			await expect(rows(setup)).resolves.toBe(0);
			expect(logs()).toContain('Removing attachment files failed');
			expect(logs()).not.toContain('secret path');
		});
	});

	it('takes no file without a storage', async () => {
		const setup = await start({ storage: false });

		expect(answerOf(await announce(setup))).toStrictEqual(STORAGE_OFF);
		await expect(rows(setup)).resolves.toBe(0);
		await expect(read(setup, setup.entryId)).resolves.toMatchObject({ filesEnabled: false });
	});
});
