import type { Logger } from '@nestjs/common';

import { logError } from '#/common/error-log';

/**
 * @param status - The HTTP status, or `null`.
 * @returns It as text.
 */
function statusText(status: number | null): string {
	return `status ${status === null ? 'none' : String(status)}`;
}

/**
 * A mail that did not go out. It names only the HTTP status, never the address, the subject or the
 * provider's answer, so it may be logged and printed.
 */
export class MailSendError extends Error {
	/** @param status - The provider's HTTP status, or `null` for a network error or a timeout. */
	public constructor(public readonly status: number | null) {
		super(`Mail delivery failed (${statusText(status)})`);
		this.name = 'MailSendError';
	}
}

/**
 * Logs why a mail did not go out, with nothing about the mail or its recipient.
 *
 * @param logger - The logger.
 * @param text - What failed, fixed text.
 * @param error - Anything thrown.
 */
export function logMailFailure(logger: Pick<Logger, 'error'>, text: string, error: unknown): void {
	if (error instanceof MailSendError) logger.error(`${text} (${statusText(error.status)})`);
	else logError(logger, text, error);
}
