import { Module } from '@nestjs/common';

import { ProvidersController } from '#/providers/providers.controller';
import { ProvidersService } from '#/providers/providers.service';

// `DB` and `CLOCK` come from their global modules.
@Module({ controllers: [ProvidersController], providers: [ProvidersService] })
export class ProvidersModule {}
