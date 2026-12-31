/* oxlint-disable vitest/max-expects -- each case walks one story of the storage */
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, open, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';

import { MAX_ATTACHMENT_BYTES } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { systemClock } from '#/common/clock';
import { DiskStorage } from '#/storage/disk-storage';
import type { StoredFile } from '#/storage/file-storage';
import { captureLogs } from '#test/logs';

// An invented test value, never used outside the tests.
const AUTH_SECRET = 'Beispiel-Geheimnis-nur-fuer-Tests-9f3c2a7e';
const CONTENT = 'Beispielinhalt';

const newKey = (extension = 'pdf'): string => `attachments/${randomUUID()}.${extension}`;

describe(DiskStorage, () => {
	let folder: string;
	let storage: DiskStorage;

	beforeEach(async () => {
		folder = await mkdtemp(path.join(tmpdir(), 'wegweiser-storage-'));
		storage = new DiskStorage({ authSecret: AUTH_SECRET, clock: systemClock, folder });
	});

	afterEach(async () => {
		vi.restoreAllMocks();
		await rm(folder, { force: true, recursive: true });
	});

	const save = async (key: string, content = CONTENT): Promise<string> =>
		storage.save(key, Buffer.byteLength(content), Readable.from([Buffer.from(content)]));

	it('stores, reports, reads, lists and removes a file', async () => {
		const key = newKey();

		await expect(save(key)).resolves.toBe('stored');
		await expect(storage.stat(key)).resolves.toStrictEqual({ size: CONTENT.length });

		const stream = await storage.read(key);

		expect(stream).not.toBeNull();
		// oxlint-disable-next-line vitest/no-conditional-in-test -- only for the types: checked above
		await expect(text(stream ?? Readable.from([]))).resolves.toBe(CONTENT);

		const listed = await storage.list();

		expect(listed.files.map((file: Readonly<Pick<StoredFile, 'key'>>) => file.key)).toStrictEqual([
			key,
		]);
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

		expect(
			[...first.files, ...second.files].map((file: Readonly<Pick<StoredFile, 'key'>>) => file.key),
		).toStrictEqual(keys);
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

		const source = Readable.from([Buffer.from(CONTENT)]);

		await expect(storage.save(key, size, source)).resolves.toBe(result);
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

	it.each(['save', 'list'])(
		'removes what a crash left behind more than a day ago, at %s',
		async (call) => {
			const incoming = path.join(folder, 'incoming');
			await mkdir(incoming, { recursive: true });
			const hoursAgo = async (name: string, hours: number): Promise<void> => {
				const file = path.join(incoming, name);
				await writeFile(file, CONTENT);
				const written = new Date(Date.now() - hours * 3_600_000);
				await utimes(file, written, written);
			};
			await hoursAgo('alt', 25);
			await hoursAgo('jung', 23);

			// oxlint-disable-next-line vitest/no-conditional-in-test -- the two calls that clean up
			await (call === 'save' ? save(newKey()) : storage.list());

			await expect(readdir(incoming)).resolves.toStrictEqual(['jung']);
		},
	);

	it('stores and lists all the same when cleaning up fails, and logs it', async () => {
		// Only files belong there: removing a folder fails.
		const stray = path.join(folder, 'incoming', 'folder');
		await mkdir(stray, { recursive: true });
		await utimes(stray, new Date(0), new Date(0));
		const logs = captureLogs();
		const key = newKey();

		await expect(save(key)).resolves.toBe('stored');
		await expect(storage.list()).resolves.toMatchObject({ files: [{ key }] });
		expect(logs().match(/Removing incomplete uploads failed/gu)).toHaveLength(2);
	});

	it('lists only storage keys', async () => {
		const key = newKey();
		await save(key);
		await writeFile(path.join(folder, 'attachments', '.DS_Store'), '');
		await writeFile(path.join(folder, 'attachments', 'notes.txt'), '');

		const listed = await storage.list();

		expect(listed.files.map((file: Readonly<Pick<StoredFile, 'key'>>) => file.key)).toStrictEqual([
			key,
		]);
		await expect(
			storage.remove(listed.files.map((file: Readonly<Pick<StoredFile, 'key'>>) => file.key)),
		).resolves.toBeUndefined();
	});

	it.each([0, -1, 1.5, Number.NaN, MAX_ATTACHMENT_BYTES + 1])(
		'refuses an upload of %s bytes',
		async (size) => {
			await expect(
				storage.uploadTarget({
					contentType: 'application/pdf',
					key: newKey(),
					size,
					userId: randomUUID(),
					validUntil: new Date(),
				}),
			).rejects.toThrow('upload size');
		},
	);

	it('writes a file through to the disk before it gets its key', async () => {
		const probe = await open(path.join(folder, 'probe'), 'w');
		await probe.close();
		// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Node exports no `FileHandle` class
		const sync = vi.spyOn(Object.getPrototypeOf(probe) as typeof probe, 'sync');

		await save(newKey());

		expect(sync).toHaveBeenCalledOnce();
	});
});
