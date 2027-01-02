/* oxlint-disable typescript/prefer-readonly-parameter-types -- answers and rows are mutable types */
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
	type MaintenanceDetail,
	type Role,
	type UploadTicket,
	uploadTicketSchema,
} from '@wegweiser/shared';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { maintenanceConfirmations, maintenanceFiles } from '#/db/schema';
import { FILE_STORAGE, type FileStorage } from '#/storage/file-storage';
import { captureLogs } from '#test/logs';
import {
	type Setup,
	MAINTENANCE,
	NOW,
	change,
	read,
	send,
	startMaintenance,
} from '#test/maintenance';
import { kindsOf } from '#test/maintenance-dates';
import {
	type StoredFiles,
	CONTENT,
	FILE,
	confirm,
	download,
	fileEvents,
	remove,
	rows,
	stored,
	upload,
} from '#test/maintenance-files';
import { confirmWeeks, createWeekly } from '#test/maintenance-weeks';
import type { TestApp } from '#test/test-app';
import { type Route, answerOf, signedIn, write, writeRequest } from '#test/users';

const EVIL_ORIGIN = 'https://evil.example';
const FIRST = '2026-11-02';
const SECOND = '2026-11-09';
const PHOTO = { ...FILE, name: 'Liste.jpg', type: 'image/jpeg' };

const UNAUTHENTICATED = { body: { error: 'unauthenticated' }, status: 401 };
const FORBIDDEN = { body: { error: 'forbidden' }, status: 403 };
const NOT_FOUND = { body: { error: 'not_found' }, status: 404 };
const INVALID = { body: { error: 'invalid_request' }, status: 400 };
const UPLOAD_FAILED = { body: { error: 'upload_failed' }, status: 400 };
const STORAGE_OFF = { body: { error: 'storage_off' }, status: 503 };

/** The app with a disk storage and an entry whose first two weeks were confirmed in one step. */
interface WeekFiles extends Setup, StoredFiles {
	readonly entryId: string;
	readonly confirmationId: string;
}

async function announce(setup: WeekFiles, body: object = PHOTO): Promise<request.Response> {
	return send(setup, ['post', `/confirmations/${setup.confirmationId}/files`], body);
}

async function ticketFor(setup: WeekFiles): Promise<UploadTicket> {
	const res = await announce(setup);

	expect(res.status).toBe(201);

	return uploadTicketSchema.parse(res.body);
}

/**
 * Announces, sends and confirms a photo.
 *
 * @param setup - The app.
 * @returns The new file's id.
 */
async function attach(setup: WeekFiles): Promise<string> {
	const ticket = await ticketFor(setup);
	await upload(setup, ticket);

	await expect(confirm(setup, ticket.id)).resolves.toMatchObject({ status: 204 });

	return ticket.id;
}

async function reset(
	setup: WeekFiles,
	weeks: readonly string[],
	revision: number,
): Promise<MaintenanceDetail> {
	return change(setup, ['post', `/${setup.entryId}/weeks/reset`], { revision, weeks });
}

/**
 * @param confirmationId - A confirmation.
 * @param fileId - A file.
 * @returns The three writes of files, with their bodies.
 */
function writes(confirmationId: string, fileId: string): readonly (readonly [Route, object])[] {
	return [
		[['post', `/confirmations/${confirmationId}/files`], PHOTO],
		[['post', `/files/${fileId}/confirm`], {}],
		[['delete', `/files/${fileId}`], {}],
	];
}

describe('the files of confirmed weeks', () => {
	let app: TestApp | undefined;
	const folders: string[] = [];

	async function start({ storage = true } = {}): Promise<WeekFiles> {
		const folder = storage ? await mkdtemp(path.join(tmpdir(), 'wegweiser-weeks-')) : '';
		if (storage) folders.push(folder);
		const setup = await startMaintenance({ fileStorageDir: storage ? folder : undefined });
		({ app } = setup);
		const entryId = await createWeekly(setup);
		const confirmationId = await confirmWeeks(setup, entryId, [FIRST, SECOND]);
		return { ...setup, confirmationId, entryId, folder };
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

			for (const [[method, route], body] of writes(setup.confirmationId, id)) {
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
			const person = { ...setup, board: await signedIn(setup.app, { roles: [role] }) };

			for (const [route, body] of writes(setup.confirmationId, id)) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await send(person, route, body))).toStrictEqual(FORBIDDEN);
			}

			expect(answerOf(await download(person, id))).toStrictEqual(FORBIDDEN);
			await expect(rows(setup)).resolves.toBe(1);
		});

		it('refuses other bodies and ids, and does not find unknown confirmations', async () => {
			const setup = await start();
			const bodies = [{}, { ...PHOTO, name: 'setup.exe', type: '' }, { ...PHOTO, size: 0 }];

			for (const body of bodies) {
				// oxlint-disable-next-line no-await-in-loop -- one after another
				expect(answerOf(await announce(setup, body))).toStrictEqual(INVALID);
			}
			const [[invalid]] = writes('x', 'x');
			const [[unknown]] = writes(randomUUID(), 'x');

			expect(answerOf(await send(setup, invalid, PHOTO))).toStrictEqual(INVALID);
			expect(answerOf(await send(setup, unknown, PHOTO))).toStrictEqual(NOT_FOUND);
			await expect(rows(setup)).resolves.toBe(0);
		});

		it('lets only the uploader confirm', async () => {
			const setup = await start();
			const ticket = await ticketFor(setup);
			await upload(setup, ticket);
			const other = { ...setup, board: await signedIn(setup.app, { roles: ['board'] }) };

			expect(answerOf(await confirm(other, ticket.id))).toStrictEqual(FORBIDDEN);
		});
	});

	it('shows and serves no photo before it arrived', async () => {
		const setup = await start();
		const ticket = await ticketFor(setup);
		await upload(setup, ticket);

		expect(answerOf(await download(setup, ticket.id))).toStrictEqual(NOT_FOUND);
		await expect(read(setup, setup.entryId)).resolves.toMatchObject({
			confirmations: [{ files: [] }],
		});
	});

	it('shows a photo with its confirmation, and keeps the revision', async () => {
		const setup = await start();
		const id = await attach(setup);
		const entry = await read(setup, setup.entryId);

		expect(entry.revision).toBe(2);
		expect(entry.confirmations).toMatchObject([
			{
				files: [
					{
						createdAt: NOW.toISOString(),
						id,
						name: 'Liste.jpg',
						size: CONTENT.length,
						uploader: { id: setup.board.id },
					},
				],
				id: setup.confirmationId,
			},
		]);
	});

	it('records a photo once, without a date', async () => {
		const setup = await start();
		const id = await attach(setup);
		await confirm(setup, id);
		const entry = await read(setup, setup.entryId);

		expect(kindsOf(entry)).toStrictEqual(['file_added', 'weeks_confirmed', 'created']);
		expect(entry.history[0]).toMatchObject({ date: null, file: 'Liste.jpg' });
		await expect(fileEvents(setup)).resolves.toStrictEqual([
			{ data: { file: id }, dateId: null, kind: 'file_added' },
		]);
	});

	it('downloads a photo', async () => {
		const setup = await start();
		const id = await attach(setup);

		const res = await download(setup, id);

		expect(answerOf(res)).toStrictEqual({ body: CONTENT, status: 200 });
		expect(res.headers).toMatchObject({
			'content-disposition': `attachment; filename="Liste.jpg"; filename*=UTF-8''Liste.jpg`,
			'content-type': 'image/jpeg',
		});
	});

	it('deletes row and file of a photo, and keeps the confirmation', async () => {
		const setup = await start();
		const id = await attach(setup);

		await expect(remove(setup, id)).resolves.toMatchObject({ status: 204 });
		await expect(rows(setup)).resolves.toBe(0);
		await expect(stored(setup)).resolves.toStrictEqual([]);

		const entry = await read(setup, setup.entryId);

		expect(entry.confirmations).toMatchObject([{ files: [] }]);
		expect(entry.history[0]).toMatchObject({ date: null, file: null, kind: 'file_removed' });
	});

	it('keeps the confirmation when the upload fails, and takes the photo again', async () => {
		const setup = await start();
		const ticket = await ticketFor(setup);

		expect(answerOf(await confirm(setup, ticket.id))).toStrictEqual(UPLOAD_FAILED);
		await expect(rows(setup)).resolves.toBe(0);

		const id = await attach(setup);

		await expect(read(setup, setup.entryId)).resolves.toMatchObject({
			confirmations: [{ files: [{ id }] }],
		});
	});

	it('takes no photo without a storage', async () => {
		const setup = await start({ storage: false });

		expect(answerOf(await announce(setup))).toStrictEqual(STORAGE_OFF);
		await expect(rows(setup)).resolves.toBe(0);
	});

	describe('when weeks are taken back', () => {
		it('stay until the last week, then go with the confirmation, unconfirmed ones too', async () => {
			const setup = await start();
			await attach(setup);
			await upload(setup, await ticketFor(setup));
			const other = await confirmWeeks(setup, setup.entryId, ['2026-11-16'], 2);
			const kept = await attach({ ...setup, confirmationId: other });

			await reset(setup, [FIRST], 3);

			await expect(rows(setup)).resolves.toBe(3);
			await expect(stored(setup)).resolves.toHaveLength(3);

			const entry = await reset(setup, [SECOND], 4);

			expect(entry.confirmations).toMatchObject([{ files: [{ id: kept }], id: other }]);
			await expect(
				setup.db.select({ id: maintenanceFiles.id }).from(maintenanceFiles),
			).resolves.toStrictEqual([{ id: kept }]);
			await expect(stored(setup)).resolves.toHaveLength(1);
		});

		it('leave the storage only after the commit', async () => {
			const setup = await start();
			await attach(setup);
			const storage = setup.app.get<FileStorage>(FILE_STORAGE);
			const rowsAtRemoval: number[] = [];
			// The test database has one connection: inside an open transaction this would never answer.
			vi.spyOn(storage, 'remove').mockImplementation(async () => {
				rowsAtRemoval.push(await setup.db.$count(maintenanceConfirmations));
			});

			await reset(setup, [FIRST, SECOND], 2);

			expect(rowsAtRemoval).toStrictEqual([0]);
		});

		it('are logged when they cannot be removed, and the weeks are taken back all the same', async () => {
			const setup = await start();
			await attach(setup);
			const logs = captureLogs();
			const storage = setup.app.get<FileStorage>(FILE_STORAGE);
			vi.spyOn(storage, 'remove').mockRejectedValue(new Error('secret path'));

			const entry = await reset(setup, [FIRST, SECOND], 2);

			expect(entry.weekly?.marks).toStrictEqual([]);
			expect(logs()).toContain('Removing attachment files failed');
			expect(logs()).not.toContain('secret path');
		});

		it('take no further photo, so that a deleted entry leaves none behind', async () => {
			const setup = await start();
			const ticket = await ticketFor(setup);
			await upload(setup, ticket);
			await reset(setup, [FIRST, SECOND], 2);

			expect(answerOf(await announce(setup))).toStrictEqual(NOT_FOUND);
			expect(answerOf(await confirm(setup, ticket.id))).toStrictEqual(NOT_FOUND);

			const res = await send(setup, ['delete', `/${setup.entryId}`], { revision: 3 });

			expect(res.status).toBe(204);
			await expect(rows(setup)).resolves.toBe(0);
			await expect(stored(setup)).resolves.toStrictEqual([]);
		});
	});
});
