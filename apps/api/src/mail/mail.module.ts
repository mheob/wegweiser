import { Global, Module } from '@nestjs/common';

import { APP_CONFIG, type AppConfig } from '#/config';
import { DisabledMailSender } from '#/mail/disabled-mail-sender';
import { MAIL_SENDER, type MailSender } from '#/mail/mail-sender';
import { ScalewayMailSender } from '#/mail/scaleway-mail-sender';

// Global, so that feature modules can inject `MAIL_SENDER`.
@Global()
@Module({
	exports: [MAIL_SENDER],
	providers: [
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
