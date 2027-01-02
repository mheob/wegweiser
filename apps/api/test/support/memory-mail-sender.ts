import type { MailSender, OutgoingMail } from '#/mail/mail-sender';

// Records mails instead of sending them.
export class MemoryMailSender implements MailSender {
	/** A test switches mail off and on here. */
	public enabled = true;
	public readonly sent: OutgoingMail[] = [];

	public async send(mail: OutgoingMail): Promise<void> {
		await Promise.resolve();
		this.sent.push(mail);
	}
}
