import { Module } from '@nestjs/common';

import { NotificationDispatcher } from '#/notifications/notification-dispatcher';
import { NotificationSettingsController } from '#/notifications/notification-settings.controller';

// Everything they inject comes from global modules.
@Module({
	controllers: [NotificationSettingsController],
	exports: [NotificationDispatcher],
	providers: [NotificationDispatcher],
})
export class NotificationsModule {}
