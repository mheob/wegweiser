import { Module } from '@nestjs/common';

import { UsersController } from '#/users/users.controller';
import { UsersService } from '#/users/users.service';

// `DB`, `APP_CONFIG` and `MAIL_SENDER` come from their global modules.
@Module({
	controllers: [UsersController],
	exports: [UsersService],
	providers: [UsersService],
})
export class UsersModule {}
