import { Global, Module } from '@nestjs/common';

import { APP_CONFIG, type AppConfig } from '#/config';
import { AccessMailer } from '#/mail/access-mailer';
import { DisabledMailSender } from '#/mail/disabled-mail-sender';
import { MAIL_SENDER, MAIL_SEND_BUDGET_MS, type MailSender } from '#/mail/mail-sender';
import { ScalewayMailSender } from '#/mail/scaleway-mail-sender';

const SEND_BUDGET_MS = 4000;

// Global, so that feature modules can send mail.
@Global()
@Module({
	exports: [AccessMailer, MAIL_SENDER, MAIL_SEND_BUDGET_MS],
	providers: [
		AccessMailer,
		{ provide: MAIL_SEND_BUDGET_MS, useValue: SEND_BUDGET_MS },
		{
			inject: [APP_CONFIG],
			provide: MAIL_SENDER,
			useFactory: ({ mail }: AppConfig): MailSender =>
				mail === null
					? new DisabledMailSender()
					: new ScalewayMailSender({ from: mail.from, ...mail.scaleway }),
		},
	],
})
export class MailModule {}
