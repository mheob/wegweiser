import { Module } from '@nestjs/common';

import { AuditController } from '#/audit/audit.controller';

// `DB` comes from its global module.
@Module({ controllers: [AuditController] })
export class AuditModule {}
