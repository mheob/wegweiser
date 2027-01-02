import { Module } from '@nestjs/common';

import { MaintenanceDatesController } from '#/maintenance/maintenance-dates.controller';
import { MaintenanceDatesService } from '#/maintenance/maintenance-dates.service';
import { MaintenanceDetails } from '#/maintenance/maintenance-details';
import { MaintenanceFilesController } from '#/maintenance/maintenance-files.controller';
import { MaintenanceFilesService } from '#/maintenance/maintenance-files.service';
import { MaintenanceController } from '#/maintenance/maintenance.controller';
import { MaintenanceService } from '#/maintenance/maintenance.service';

// `DB`, `CLOCK` and `FILE_STORAGE` come from their global modules.
@Module({
	controllers: [MaintenanceDatesController, MaintenanceFilesController, MaintenanceController],
	providers: [
		MaintenanceDatesService,
		MaintenanceDetails,
		MaintenanceFilesService,
		MaintenanceService,
	],
})
export class MaintenanceModule {}
