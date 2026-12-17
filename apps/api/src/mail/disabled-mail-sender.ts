import type { MailSender, OutgoingMail } from '#/mail/mail-sender';

// Bound in stage 1b: no mail goes out. Callers check `enabled` first, so `send` is a bug if reached.
export class DisabledMailSender implements MailSender {
	public readonly enabled = false;

	public async send(_mail: OutgoingMail): Promise<void> {
		await Promise.resolve();
		throw new Error('Mail sending is disabled.');
	}
}
