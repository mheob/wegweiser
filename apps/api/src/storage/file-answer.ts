import { type Logger, StreamableFile } from '@nestjs/common';

import { logError } from '#/common/error-log';
import { contentDisposition } from '#/storage/content-disposition';
import type { Download } from '#/storage/upload-protocol';

/**
 * `nosniff` and `no-store` come with every answer of the api (`security-headers.ts`).
 *
 * @param download - The file.
 * @param logger - Who logs when sending it breaks off.
 * @returns The answer: a file to save and never to show.
 */
export function fileAnswer(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a stream
	download: Download,
	logger: Pick<Logger, 'error'>,
): StreamableFile {
	const { contentType, name, size, stream } = download;
	const file = new StreamableFile(stream, {
		disposition: contentDisposition(name),
		length: size,
		type: contentType,
	});
	// Nest's own logger would print the error's message, which holds the file's path.
	// oxlint-disable-next-line promise/prefer-await-to-callbacks, typescript/prefer-readonly-parameter-types -- Nest's hook for a stream's error
	return file.setErrorLogger((error) => {
		logError(logger, 'Sending an attachment failed', error);
	});
}
