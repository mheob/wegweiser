import { MailSendError } from '#/mail/mail-send-error';
import type { MailSender } from '#/mail/mail-sender';

/**
 * Settles only when the signal aborts, as a service that does not answer.
 *
 * @param signal - Ends the wait.
 * @returns A promise that rejects then, and never settles without a signal.
 */
export async function untilAborted(signal: AbortSignal | null | undefined): Promise<never> {
	// oxlint-disable-next-line promise/avoid-new -- wraps an event
	return new Promise((_resolve, reject) => {
		signal?.addEventListener('abort', () => {
			reject(new MailSendError(null));
		});
	});
}

/**
 * @param status - The status the mail service answers, or `null` for none.
 * @returns A mail port whose every mail fails.
 */
export function failingMailSender(status: number | null): MailSender {
	return {
		enabled: true,
		async send() {
			await Promise.resolve();
			throw new MailSendError(status);
		},
	};
}

/** @returns A mail port whose every mail waits until the caller gives up. */
export function hangingMailSender(): MailSender {
	return { enabled: true, send: async (_mail, options) => untilAborted(options?.signal) };
}
