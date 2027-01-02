import { Module } from '@nestjs/common';

import { MaintenanceController } from '#/maintenance/maintenance.controller';
import { MaintenanceService } from '#/maintenance/maintenance.service';

// `DB` and `CLOCK` come from their global modules.
@Module({ controllers: [MaintenanceController], providers: [MaintenanceService] })
export class MaintenanceModule {}
