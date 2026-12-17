export interface OutgoingMail {
	readonly to: string;
	readonly subject: string;
	readonly text: string;
	readonly kind: 'invitation' | 'reset';
}

// The port for outgoing mail. Stage 1c binds its provider adapter to `MAIL_SENDER`.
export interface MailSender {
	// Callers check it before `send`; without a provider the admin page shows the link instead.
	readonly enabled: boolean;
	readonly send: (mail: OutgoingMail) => Promise<void>;
}

export const MAIL_SENDER = Symbol('MAIL_SENDER');
