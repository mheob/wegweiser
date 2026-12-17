import type { MailSender, OutgoingMail } from '#/mail/mail-sender';

// Records mails instead of sending them.
export class MemoryMailSender implements MailSender {
	public readonly enabled = true;
	public readonly sent: OutgoingMail[] = [];

	public async send(mail: OutgoingMail): Promise<void> {
		await Promise.resolve();
		this.sent.push(mail);
	}
}
