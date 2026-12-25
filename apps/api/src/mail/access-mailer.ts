import { Inject, Injectable, Logger } from '@nestjs/common';

import { type AccessMailInput, accessMail } from '#/mail/access-mails';
import { logMailFailure } from '#/mail/mail-send-error';
import { MAIL_SENDER, MAIL_SEND_BUDGET_MS, type MailSender } from '#/mail/mail-sender';

/** Mails the links that open or renew a person's access. */
@Injectable()
export class AccessMailer {
	private readonly logger = new Logger(AccessMailer.name);

	public constructor(
		@Inject(MAIL_SENDER) private readonly mail: MailSender,
		@Inject(MAIL_SEND_BUDGET_MS) private readonly budgetMs: number,
	) {}

	/**
	 * Sends a link when mail is on. Called after the commit; a failed mail is logged and never
	 * undoes the change, because the link still works and the admin can forward it.
	 *
	 * @param to - The person's address.
	 * @param input - The link and whom it is for.
	 * @returns Whether the mail went out.
	 */
	public async send(to: string, input: AccessMailInput): Promise<boolean> {
		if (!this.mail.enabled) return false;
		try {
			const mail = await accessMail(input);
			await this.mail.send({ ...mail, to }, { signal: AbortSignal.timeout(this.budgetMs) });
			return true;
		} catch (error) {
			logMailFailure(this.logger, 'Sending the access mail failed', error);
			return false;
		}
	}
}
