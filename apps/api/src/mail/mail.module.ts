import { Global, Module } from '@nestjs/common';

import { DisabledMailSender } from '#/mail/disabled-mail-sender';
import { MAIL_SENDER } from '#/mail/mail-sender';

// Global, so that feature modules can inject `MAIL_SENDER`. Stage 1c replaces the provider.
@Global()
@Module({
	exports: [MAIL_SENDER],
	providers: [{ provide: MAIL_SENDER, useClass: DisabledMailSender }],
})
export class MailModule {}
