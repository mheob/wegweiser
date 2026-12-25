/**
 * A mail that did not go out. It names only the HTTP status, never the address, the subject or the
 * provider's answer, so it may be logged and printed.
 */
export class MailSendError extends Error {
	/** @param status - The provider's HTTP status, or `null` for a network error or a timeout. */
	public constructor(public readonly status: number | null) {
		super(`Mail delivery failed (status ${status === null ? 'none' : String(status)})`);
		this.name = 'MailSendError';
	}
}
