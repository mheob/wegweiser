/* oxlint-disable typescript/prefer-readonly-parameter-types -- streams, file handles, dates and the clock are classes */
import type { Readable } from 'node:stream';

import { randomUUID } from 'node:crypto';
import { type FileHandle, link, mkdir, open, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';

import { Logger } from '@nestjs/common';

import type { Clock } from '#/common/clock';
import { logError } from '#/common/error-log';
import {
	type FilePage,
	type FileStorage,
	type UploadFile,
	type UploadTarget,
	assertStorageKey,
	assertUploadSize,
	isStorageKey,
} from '#/storage/file-storage';
import { type UploadClaim, readUploadToken, signUploadToken } from '#/storage/upload-token';

const PAGE_SIZE = 1000;
// An upload that is older than this is not running any more.
const LEFTOVER_AGE_MS = 86_400_000;
// The folder of the keys (their first part), and the one of uploads that are not complete yet.
const FILES = 'attachments';
const INCOMING = 'incoming';

const logger = new Logger('DiskStorage');

/** What became of the bytes sent for a key. */
export type SaveResult = 'exists' | 'stored' | 'too_large' | 'too_small';

interface DiskStorageOptions {
	readonly folder: string;
	/** Signs the upload addresses. Never logged. */
	readonly authSecret: string;
	readonly clock: Clock;
	readonly pageSize?: number;
}

function hasCode(error: unknown, code: string): boolean {
	return error instanceof Error && 'code' in error && error.code === code;
}

/**
 * @param found - A call that fails when its file is missing.
 * @returns Its result, or null for a missing file.
 */
async function orNull<Result>(found: Promise<Result>): Promise<Result | null> {
	try {
		return await found;
	} catch (error) {
		if (hasCode(error, 'ENOENT')) return null;
		throw error;
	}
}

/**
 * Writes at most `size` bytes of the source. The source is not destroyed when it holds more: it is a
 * request, whose connection still has to carry the answer.
 *
 * @param file - The open file.
 * @param source - The bytes.
 * @param size - How many there must be.
 * @returns Whether there were exactly that many, or which way they differ.
 */
async function writeExactly(
	file: FileHandle,
	source: Readable,
	size: number,
): Promise<'complete' | 'too_large' | 'too_small'> {
	let received = 0;
	for await (const bytes of source.iterator({ destroyOnReturn: false })) {
		if (!Buffer.isBuffer(bytes)) throw new TypeError('An upload must be bytes');
		received += bytes.length;
		if (received > size) return 'too_large';
		await file.writeFile(bytes);
	}
	return received === size ? 'complete' : 'too_small';
}

/**
 * The storage in a folder of this machine, for development, the tests and the Docker image. The
 * browser uploads to the app itself (`PUT /api/uploads/:token`).
 */
export class DiskStorage implements FileStorage {
	public constructor(private readonly options: DiskStorageOptions) {}

	// oxlint-disable-next-line typescript/require-await -- the interface is asynchronous: a refusal rejects
	public async uploadTarget(file: UploadFile): Promise<UploadTarget> {
		assertStorageKey(file.key);
		assertUploadSize(file.size);
		const token = signUploadToken(file, this.options.authSecret);
		return { headers: { 'Content-Type': file.contentType }, url: `/api/uploads/${token}` };
	}

	/**
	 * @param token - The token of an upload address.
	 * @returns What it allows, or null when it is altered or expired.
	 */
	public claimOf(token: string): UploadClaim | null {
		return readUploadToken(token, this.options.authSecret, this.options.clock.now());
	}

	/**
	 * Streams the bytes to a file of their own and gives it the key only when they are complete, so
	 * no key ever shows half a file.
	 *
	 * @param key - Where to store them.
	 * @param size - How many there must be.
	 * @param source - The bytes.
	 * @returns `stored`, or why nothing was stored. A stored file is never replaced.
	 */
	public async save(key: string, size: number, source: Readable): Promise<SaveResult> {
		const target = this.pathOf(key);
		await this.removeLeftovers();
		if ((await orNull(stat(target))) !== null) return 'exists';
		return this.write(target, size, source);
	}

	public async stat(key: string): Promise<{ size: number } | null> {
		const found = await orNull(stat(this.pathOf(key)));
		return found === null ? null : { size: found.size };
	}

	public async read(key: string): Promise<Readable | null> {
		// Opened first, so that a missing file is an answer and not an error of the stream.
		const file = await orNull(open(this.pathOf(key)));
		return file === null ? null : file.createReadStream();
	}

	public async remove(keys: readonly string[]): Promise<void> {
		// All keys first: one that is refused removes nothing.
		const paths = keys.map((key) => this.pathOf(key));
		await Promise.all(paths.map(async (file) => rm(file, { force: true })));
	}

	public async list(cursor?: string): Promise<FilePage> {
		await this.removeLeftovers();
		const names = (await orNull(readdir(path.join(this.options.folder, FILES)))) ?? [];
		const rest = names
			.map((name) => `${FILES}/${name}`)
			// A stray file (`.DS_Store`) is not ours, and `remove` would refuse it.
			.filter((key) => isStorageKey(key) && (cursor === undefined || key > cursor))
			// By code units, like the cursor above; `localeCompare` would skip files.
			// oxlint-disable-next-line eslint/no-magic-numbers -- no two are the same
			.toSorted((one, other) => (one < other ? -1 : 1));
		const keys = rest.slice(0, this.options.pageSize ?? PAGE_SIZE);
		const files = await Promise.all(
			keys.map(async (key) => {
				const found = await orNull(stat(path.join(this.options.folder, key)));
				return found === null ? null : { key, storedAt: found.mtime };
			}),
		);
		return {
			// A file removed since the folder was read is left out.
			files: files.filter((file) => file !== null),
			// oxlint-disable-next-line eslint/no-magic-numbers -- the last one
			...(rest.length > keys.length ? { cursor: keys.at(-1) } : {}),
		};
	}

	/**
	 * Removes what a crash left among the incomplete uploads: half a file, or a second name of a
	 * stored one, which would keep its content after the file is removed. A failure is only logged: it
	 * must not stop an upload or the list, and the next call tries again.
	 */
	private async removeLeftovers(): Promise<void> {
		try {
			await this.removeOldIncoming();
		} catch (error) {
			logError(logger, 'Removing incomplete uploads failed', error);
		}
	}

	private async removeOldIncoming(): Promise<void> {
		const incoming = path.join(this.options.folder, INCOMING);
		const names = (await orNull(readdir(incoming))) ?? [];
		const oldest = this.options.clock.now().getTime() - LEFTOVER_AGE_MS;
		await Promise.all(
			names.map(async (name) => {
				const file = path.join(incoming, name);
				// Gone already, when its upload has just ended.
				const found = await orNull(stat(file));
				if (found !== null && found.mtimeMs < oldest) await rm(file, { force: true });
			}),
		);
	}

	/**
	 * @param target - The path of the key.
	 * @param size - How many bytes there must be.
	 * @param source - The bytes.
	 * @returns `stored`, or why nothing was stored.
	 */
	// oxlint-disable-next-line eslint/max-statements -- one sequence with its cleanup
	private async write(target: string, size: number, source: Readable): Promise<SaveResult> {
		const incoming = path.join(this.options.folder, INCOMING);
		await mkdir(incoming, { recursive: true });
		await mkdir(path.dirname(target), { recursive: true });
		const temporary = path.join(incoming, randomUUID());
		try {
			const file = await open(temporary, 'wx');
			try {
				const written = await writeExactly(file, source, size);
				if (written !== 'complete') return written;
				// On the disk before the file gets its key, so a key never names a file that a crash cut.
				await file.sync();
			} finally {
				await file.close();
			}
			// A second name, not a rename: `rename` would replace a file that another upload of the same
			// key stored in the meantime, `link` fails.
			await link(temporary, target);
			return 'stored';
		} catch (error) {
			if (hasCode(error, 'EEXIST')) return 'exists';
			throw error;
		} finally {
			await this.removeTemporary(temporary);
		}
	}

	/**
	 * A failure is only logged: the file may be stored already, and `removeLeftovers` tries again.
	 *
	 * @param file - The path of an upload that has ended.
	 */
	private async removeTemporary(file: string): Promise<void> {
		try {
			await rm(file, { force: true });
		} catch (error) {
			logError(logger, 'Removing an incomplete upload failed', error);
		}
	}

	private pathOf(key: string): string {
		assertStorageKey(key);
		return path.join(this.options.folder, key);
	}
}
