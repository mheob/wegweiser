import { Module } from '@nestjs/common';

import { RetentionService } from '#/retention/retention.service';
import { UsersModule } from '#/users/users.module';

// `DB`, `CLOCK` and `FILE_STORAGE` come from their global modules.
@Module({ exports: [RetentionService], imports: [UsersModule], providers: [RetentionService] })
export class RetentionModule {}
