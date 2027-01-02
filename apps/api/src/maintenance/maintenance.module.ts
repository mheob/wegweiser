import { Module } from '@nestjs/common';

import { MaintenanceDatesController } from '#/maintenance/maintenance-dates.controller';
import { MaintenanceDatesService } from '#/maintenance/maintenance-dates.service';
import { MaintenanceDetails } from '#/maintenance/maintenance-details';
import { MaintenanceFilesController } from '#/maintenance/maintenance-files.controller';
import { MaintenanceFilesService } from '#/maintenance/maintenance-files.service';
import { MaintenanceWeeksController } from '#/maintenance/maintenance-weeks.controller';
import { MaintenanceWeeksService } from '#/maintenance/maintenance-weeks.service';
import { MaintenanceController } from '#/maintenance/maintenance.controller';
import { MaintenanceService } from '#/maintenance/maintenance.service';

// `DB`, `CLOCK` and `FILE_STORAGE` come from their global modules.
@Module({
	controllers: [
		MaintenanceDatesController,
		MaintenanceFilesController,
		MaintenanceWeeksController,
		MaintenanceController,
	],
	providers: [
		MaintenanceDatesService,
		MaintenanceDetails,
		MaintenanceFilesService,
		MaintenanceService,
		MaintenanceWeeksService,
	],
})
export class MaintenanceModule {}
