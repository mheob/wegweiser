import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';

import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { systemClock } from '#/common/clock';
import { DiskStorage } from '#/storage/disk-storage';

// An invented test value, never used outside the tests.
const AUTH_SECRET = 'Beispiel-Geheimnis-nur-fuer-Tests-9f3c2a7e';
const CONTENT = 'Beispielinhalt';

const newKey = (extension = 'pdf'): string => `attachments/${randomUUID()}.${extension}`;

let folder = '';
let storage: DiskStorage;

beforeEach(async () => {
	folder = await mkdtemp(path.join(tmpdir(), 'wegweiser-storage-'));
	storage = new DiskStorage({ authSecret: AUTH_SECRET, clock: systemClock, folder });
});

afterEach(async () => {
	await rm(folder, { force: true, recursive: true });
});

const save = async (key: string, content = CONTENT): Promise<string> =>
	storage.save(key, Buffer.byteLength(content), Readable.from([Buffer.from(content)]));

describe(DiskStorage, () => {
	it('stores, reports, reads, lists and removes a file', async () => {
		const key = newKey();

		await expect(save(key)).resolves.toBe('stored');
		await expect(storage.stat(key)).resolves.toStrictEqual({ size: CONTENT.length });

		const stream = await storage.read(key);

		expect(stream).not.toBeNull();
		await expect(text(stream ?? Readable.from([]))).resolves.toBe(CONTENT);

		const listed = await storage.list();

		expect(listed.files.map((file) => file.key)).toStrictEqual([key]);
		expect(listed.files[0]?.storedAt).toBeInstanceOf(Date);
		expect(listed.cursor).toBeUndefined();

		await storage.remove([key]);

		await expect(storage.stat(key)).resolves.toBeNull();
		await expect(storage.read(key)).resolves.toBeNull();
		await expect(storage.list()).resolves.toStrictEqual({ files: [] });
	});

	it('answers a fresh folder with no files', async () => {
		await expect(storage.list()).resolves.toStrictEqual({ files: [] });
		await expect(storage.stat(newKey())).resolves.toBeNull();
	});

	it('removes missing keys without an error', async () => {
		await expect(storage.remove([newKey(), newKey()])).resolves.toBeUndefined();
	});

	it('pages the list', async () => {
		const keys = [newKey(), newKey(), newKey()].toSorted();
		await Promise.all(keys.map(async (key) => save(key)));
		const paged = new DiskStorage({
			authSecret: AUTH_SECRET,
			clock: systemClock,
			folder,
			pageSize: 2,
		});

		const first = await paged.list();
		const second = await paged.list(first.cursor);

		expect([...first.files, ...second.files].map((file) => file.key)).toStrictEqual(keys);
		expect(first.files).toHaveLength(2);
		expect(second.cursor).toBeUndefined();
	});

	it.each([
		'attachments/../secret.pdf',
		'../attachments/11111111-1111-4111-8111-111111111111.pdf',
		'attachments/a/11111111-1111-4111-8111-111111111111.pdf',
		'attachments/11111111-1111-4111-8111-111111111111.pdf/..',
		'attachments/11111111-1111-4111-8111-111111111111.exe',
		'attachments/name.pdf',
		'/etc/passwd',
		'',
	])('refuses the key "%s"', async (key) => {
		await expect(save(key)).rejects.toThrow('storage key');
		await expect(storage.stat(key)).rejects.toThrow('storage key');
		await expect(storage.read(key)).rejects.toThrow('storage key');
		await expect(storage.remove([key])).rejects.toThrow('storage key');
		await expect(
			storage.uploadTarget({
				contentType: 'application/pdf',
				key,
				size: 1,
				userId: randomUUID(),
				validUntil: new Date(),
			}),
		).rejects.toThrow('storage key');
	});

	it.each([
		['too_large', CONTENT.length - 1],
		['too_small', CONTENT.length + 1],
	])('leaves no file when the content is %s', async (result, size) => {
		const key = newKey();

		await expect(storage.save(key, size, Readable.from([Buffer.from(CONTENT)]))).resolves.toBe(
			result,
		);
		await expect(storage.stat(key)).resolves.toBeNull();
		await expect(readdir(path.join(folder, 'incoming'))).resolves.toStrictEqual([]);
	});

	it('never replaces a file, also when two uploads run at once', async () => {
		const key = newKey();

		const results = await Promise.all([save(key, 'erster'), save(key, 'zweite')]);

		expect(results.toSorted()).toStrictEqual(['exists', 'stored']);
		await expect(save(key)).resolves.toBe('exists');
		await expect(readdir(path.join(folder, 'incoming'))).resolves.toStrictEqual([]);
	});
});
