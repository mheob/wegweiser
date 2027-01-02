/* oxlint-disable typescript/prefer-readonly-parameter-types -- answers and rows are mutable types */
import { readdir } from 'node:fs/promises';
import path from 'node:path';

import type { UploadTicket } from '@wegweiser/shared';
import { asc } from 'drizzle-orm';
import type request from 'supertest';
import { expect } from 'vite-plus/test';

import { maintenanceEvents, maintenanceFiles } from '#/db/schema';
import { type Setup, get, send } from '#test/maintenance';
import { writeRequest } from '#test/users';

const NO_CONTENT = 204;
const CONTENT = Buffer.from('%PDF-1.7 Beispiel');
const FILE = { name: 'Bericht.pdf', size: CONTENT.length, type: 'application/pdf' };

/** Where the files of a test are; empty without a storage. */
interface StoredFiles {
	readonly folder: string;
}

/**
 * Sends the bytes of an announced file.
 *
 * @param setup - The app.
 * @param ticket - Where to.
 */
async function upload(setup: Setup, ticket: UploadTicket): Promise<void> {
	const res = await writeRequest(setup.app, 'put', ticket.upload.url)
		.set('Cookie', setup.board.cookie)
		.set(ticket.upload.headers)
		.send(CONTENT);

	expect(res.status).toBe(NO_CONTENT);
}

/**
 * @param setup - The app.
 * @param fileId - The file.
 * @returns The answer.
 */
async function confirm(setup: Setup, fileId: string): Promise<request.Response> {
	return send(setup, ['post', `/files/${fileId}/confirm`], {});
}

/**
 * @param setup - The app.
 * @param fileId - The file.
 * @returns The answer.
 */
async function download(setup: Setup, fileId: string): Promise<request.Response> {
	return get(setup, `/files/${fileId}/file`);
}

/**
 * @param setup - The app.
 * @param fileId - The file.
 * @returns The answer.
 */
async function remove(setup: Setup, fileId: string): Promise<request.Response> {
	return send(setup, ['delete', `/files/${fileId}`], {});
}

/**
 * @param setup - The app.
 * @returns How many rows there are.
 */
async function rows(setup: Setup): Promise<number> {
	return setup.db.$count(maintenanceFiles);
}

/**
 * @param setup - The app.
 * @returns The names of the stored files.
 */
async function stored(setup: StoredFiles): Promise<string[]> {
	return readdir(path.join(setup.folder, 'attachments')).catch(() => []);
}

/**
 * @param setup - The app.
 * @returns What the history stores about files, oldest first.
 */
async function fileEvents(
	setup: Setup,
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

export type { StoredFiles };
export { confirm, CONTENT, download, FILE, fileEvents, remove, rows, stored, upload };
