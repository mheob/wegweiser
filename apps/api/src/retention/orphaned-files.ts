/* oxlint-disable typescript/prefer-readonly-parameter-types -- a storage, and files with their dates */
import { storedFileKeys } from '#/db/attachment-retention';
import type { Db } from '#/db/client';
import type { FileStorage, StoredFile } from '#/storage/file-storage';

/** A list of more unknown files than this, and than half of all, is not to be trusted. */
const MOST_UNKNOWN = 20;
/** The most files one run removes. */
const FILES_PER_RUN = 100;

/**
 * The job's log names an error by its class only, so this one says by its name what happened: the
 * database does not fit the storage (restored, emptied or another one). Nothing was removed.
 */
class OrphanSafetyStopError extends Error {
	public override readonly name = 'OrphanSafetyStopError';
}

async function listAll(storage: Pick<FileStorage, 'list'>): Promise<StoredFile[]> {
	let page = await storage.list();
	const files: StoredFile[] = [...page.files];
	while (page.cursor !== undefined) {
		// oxlint-disable-next-line no-await-in-loop -- one page after the other
		page = await storage.list(page.cursor);
		files.push(...page.files);
	}
	return files;
}

/**
 * Removes files that no row points to: what a failed removal or an interrupted upload left.
 *
 * @param db - The database.
 * @param storage - The storage.
 * @param before - Only files stored before this time.
 * @returns The number of removed files.
 * @throws {OrphanSafetyStopError} When files are unknown and no table has a row, or more than half
 *   and more than 20 of them are unknown.
 */
// oxlint-disable-next-line max-params -- what is known, what is stored and how old
async function removeOrphanedFiles(
	db: Db,
	storage: FileStorage,
	before: Readonly<Date>,
): Promise<number> {
	const files = await listAll(storage);
	// Read after the list: a row is there before its file, so a new file is never unknown.
	const known = await storedFileKeys(db);
	const unknown = files.filter((file: Readonly<StoredFile>) => !known.has(file.key));
	if (unknown.length === 0) return 0;
	const mostlyUnknown = unknown.length > MOST_UNKNOWN && unknown.length * 2 > files.length;
	if (known.size === 0 || mostlyUnknown) throw new OrphanSafetyStopError();
	const keys = unknown
		.filter((file: Readonly<StoredFile>) => file.storedAt < before)
		.toSorted(
			(first: Readonly<StoredFile>, second: Readonly<StoredFile>) =>
				first.storedAt.getTime() - second.storedAt.getTime(),
		)
		.slice(0, FILES_PER_RUN)
		.map((file: Readonly<StoredFile>) => file.key);
	if (keys.length > 0) await storage.remove(keys);
	return keys.length;
}

export { OrphanSafetyStopError, removeOrphanedFiles };
