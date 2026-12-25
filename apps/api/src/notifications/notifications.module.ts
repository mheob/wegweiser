import { Module } from '@nestjs/common';

import { NotificationSettingsController } from '#/notifications/notification-settings.controller';

// `DB` and `MAIL_SENDER` come from their global modules.
@Module({ controllers: [NotificationSettingsController] })
export class NotificationsModule {}
