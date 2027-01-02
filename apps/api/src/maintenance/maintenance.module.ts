import { Module } from '@nestjs/common';

import { MaintenanceDatesController } from '#/maintenance/maintenance-dates.controller';
import { MaintenanceDatesService } from '#/maintenance/maintenance-dates.service';
import { MaintenanceController } from '#/maintenance/maintenance.controller';
import { MaintenanceService } from '#/maintenance/maintenance.service';

// `DB` and `CLOCK` come from their global modules.
@Module({
	controllers: [MaintenanceDatesController, MaintenanceController],
	providers: [MaintenanceDatesService, MaintenanceService],
})
export class MaintenanceModule {}
