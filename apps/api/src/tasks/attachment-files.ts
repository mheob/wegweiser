import type { Logger } from '@nestjs/common';

import { logError } from '#/common/error-log';
import type { FileStorage } from '#/storage/file-storage';

/**
 * Removes the files of rows that are gone already, so after their commit. A failure is only logged:
 * the change has happened, and the daily job removes what no row points to.
 *
 * @param storage - The storage, or null without one.
 * @param keys - The storage keys.
 * @param logger - Who logs.
 */
// oxlint-disable-next-line max-params -- from where, what and who logs
export async function removeFiles(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a storage
	storage: FileStorage | null,
	keys: readonly string[],
	logger: Pick<Logger, 'error'>,
): Promise<void> {
	if (storage === null || keys.length === 0) return;
	try {
		await storage.remove(keys);
	} catch (error) {
		logError(logger, 'Removing attachment files failed', error);
	}
}
