import { Module } from '@nestjs/common';

import { NotificationsModule } from '#/notifications/notifications.module';
import { UsersController } from '#/users/users.controller';
import { UsersService } from '#/users/users.service';

// `DB`, `APP_CONFIG`, `CLOCK` and `AccessMailer` come from their global modules.
@Module({
	controllers: [UsersController],
	exports: [UsersService],
	imports: [NotificationsModule],
	providers: [UsersService],
})
export class UsersModule {}
