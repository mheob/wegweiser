import type { Locale } from '@wegweiser/shared';

export interface OutgoingMail {
	readonly to: string;
	readonly subject: string;
	readonly text: string;
	/** The language of the subject and the text. */
	readonly locale: Locale;
	readonly kind: 'invitation' | 'reset' | 'notification' | 'digest' | 'test';
}

// The port for outgoing mail. `MailModule` binds the provider to `MAIL_SENDER`.
export interface MailSender {
	// Callers check it before `send`; without a provider the admin page shows the link instead.
	readonly enabled: boolean;
	/** Rejects with `MailSendError` when the mail did not go out, also when `signal` aborts first. */
	readonly send: (mail: OutgoingMail, options?: { readonly signal?: AbortSignal }) => Promise<void>;
}

export const MAIL_SENDER = Symbol('MAIL_SENDER');

/**
 * Injection token for how long one request waits for its mails, all recipients together, in
 * milliseconds.
 */
export const MAIL_SEND_BUDGET_MS = Symbol('MAIL_SEND_BUDGET_MS');
