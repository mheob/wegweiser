import { Body, Controller, HttpCode, HttpStatus, Inject, Param, Post, Put } from '@nestjs/common';
import {
	API_PATHS,
	type DoneMaintenanceRequest,
	type DropMaintenanceRequest,
	type IdParam,
	type MaintenanceAnnouncedRequest,
	type MaintenanceAppointmentRequest,
	type MaintenanceDetail,
	type MaintenanceDueRequest,
	type MaintenanceOutageRequest,
	type MaintenanceReportRequest,
	type MaintenanceRevisionRequest,
	type PastMaintenanceRequest,
	type RecordMaintenanceRequest,
	doneMaintenanceSchema,
	dropMaintenanceSchema,
	idParamSchema,
	maintenanceAnnouncedSchema,
	maintenanceAppointmentSchema,
	maintenanceDueSchema,
	maintenanceOutageSchema,
	maintenanceReportSchema,
	maintenanceRevisionSchema,
	pastMaintenanceSchema,
	recordMaintenanceSchema,
} from '@wegweiser/shared';

import { CurrentPrincipal, RequireAppPermission } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { MaintenanceDatesService } from '#/maintenance/maintenance-dates.service';

/** The due dates of the entries and their log: only for Beirat, as `MaintenanceController`. */
@RequireAppPermission('maintenance.manage')
// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
@Controller(API_PATHS.maintenance.replace(/^\/api\//u, ''))
export class MaintenanceDatesController {
	public constructor(
		@Inject(MaintenanceDatesService) private readonly dates: MaintenanceDatesService,
	) {}

	@Put('dates/:id/due')
	public async moveDue(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: maintenanceDueSchema }) body: Readonly<MaintenanceDueRequest>,
	): Promise<MaintenanceDetail> {
		return this.dates.moveDue(principal.userId, params.id, body);
	}

	@Put('dates/:id/appointment')
	public async setAppointment(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: maintenanceAppointmentSchema }) body: Readonly<MaintenanceAppointmentRequest>,
	): Promise<MaintenanceDetail> {
		return this.dates.setAppointment(principal.userId, params.id, body);
	}

	@Put('dates/:id/outage')
	public async setOutage(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: maintenanceOutageSchema }) body: Readonly<MaintenanceOutageRequest>,
	): Promise<MaintenanceDetail> {
		return this.dates.setOutage(principal.userId, params.id, body);
	}

	@Put('dates/:id/announced')
	public async setAnnounced(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: maintenanceAnnouncedSchema }) body: Readonly<MaintenanceAnnouncedRequest>,
	): Promise<MaintenanceDetail> {
		return this.dates.setAnnounced(principal.userId, params.id, body);
	}

	@Post('dates/:id/done')
	@HttpCode(HttpStatus.OK)
	public async done(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: doneMaintenanceSchema }) body: Readonly<DoneMaintenanceRequest>,
	): Promise<MaintenanceDetail> {
		return this.dates.done(principal.userId, params.id, body);
	}

	@Post('dates/:id/drop')
	@HttpCode(HttpStatus.OK)
	public async drop(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: dropMaintenanceSchema }) body: Readonly<DropMaintenanceRequest>,
	): Promise<MaintenanceDetail> {
		return this.dates.drop(principal.userId, params.id, body);
	}

	@Put('dates/:id/record')
	public async correct(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: recordMaintenanceSchema }) body: Readonly<RecordMaintenanceRequest>,
	): Promise<MaintenanceDetail> {
		return this.dates.correct(principal.userId, params.id, body);
	}

	@Put('dates/:id/report')
	public async setReport(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: maintenanceReportSchema }) body: Readonly<MaintenanceReportRequest>,
	): Promise<MaintenanceDetail> {
		return this.dates.setReport(principal.userId, params.id, body);
	}

	@Post('dates/:id/reopen')
	@HttpCode(HttpStatus.OK)
	public async reopen(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: maintenanceRevisionSchema }) body: Readonly<MaintenanceRevisionRequest>,
	): Promise<MaintenanceDetail> {
		return this.dates.reopen(principal.userId, params.id, body.revision);
	}

	@Post(':id/past')
	@HttpCode(HttpStatus.OK)
	public async addPast(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: pastMaintenanceSchema }) body: Readonly<PastMaintenanceRequest>,
	): Promise<MaintenanceDetail> {
		return this.dates.addPast(principal.userId, params.id, body);
	}
}
