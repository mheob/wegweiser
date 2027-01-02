/* oxlint-disable typescript/prefer-readonly-parameter-types -- the note of an entry is a document of mutable arrays */
import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Inject,
	Param,
	Post,
	Put,
} from '@nestjs/common';
import {
	API_PATHS,
	type CreateMaintenanceRequest,
	type CreatedResponse,
	type IdParam,
	type MaintenanceDetail,
	type MaintenanceListResponse,
	type MaintenancePeopleResponse,
	type MaintenanceRevisionRequest,
	type ResumeMaintenanceRequest,
	type UpdateMaintenanceRequest,
	createMaintenanceSchema,
	idParamSchema,
	maintenanceRevisionSchema,
	resumeMaintenanceSchema,
	updateMaintenanceSchema,
} from '@wegweiser/shared';

import { CurrentPrincipal, RequireAppPermission } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { MaintenanceService } from '#/maintenance/maintenance.service';

/** The entries of the maintenance: only for Beirat, not for an admin or the HV without the role. */
@RequireAppPermission('maintenance.manage')
// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
@Controller(API_PATHS.maintenance.replace(/^\/api\//u, ''))
export class MaintenanceController {
	public constructor(
		@Inject(MaintenanceService) private readonly maintenance: MaintenanceService,
	) {}

	@Get()
	public async list(): Promise<MaintenanceListResponse> {
		return { entries: await this.maintenance.list() };
	}

	@Post()
	public async create(
		@CurrentPrincipal() principal: Principal,
		@Body({ schema: createMaintenanceSchema }) body: Readonly<CreateMaintenanceRequest>,
	): Promise<CreatedResponse> {
		return { id: await this.maintenance.create(principal.userId, body) };
	}

	// Before `:id`, which would take it for an id.
	@Get('people')
	public async people(): Promise<MaintenancePeopleResponse> {
		return { people: await this.maintenance.people() };
	}

	@Get(':id')
	public async detail(
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<MaintenanceDetail> {
		return this.maintenance.detail(params.id);
	}

	@Put(':id')
	public async update(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: updateMaintenanceSchema }) body: Readonly<UpdateMaintenanceRequest>,
	): Promise<MaintenanceDetail> {
		return this.maintenance.update(principal.userId, params.id, body);
	}

	@Post(':id/end')
	@HttpCode(HttpStatus.OK)
	public async end(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: maintenanceRevisionSchema }) body: Readonly<MaintenanceRevisionRequest>,
	): Promise<MaintenanceDetail> {
		return this.maintenance.end(principal.userId, params.id, body.revision);
	}

	@Post(':id/resume')
	@HttpCode(HttpStatus.OK)
	public async resume(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: resumeMaintenanceSchema }) body: Readonly<ResumeMaintenanceRequest>,
	): Promise<MaintenanceDetail> {
		return this.maintenance.resume(principal.userId, params.id, body);
	}

	@Delete(':id')
	@HttpCode(HttpStatus.NO_CONTENT)
	public async remove(
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: maintenanceRevisionSchema }) body: Readonly<MaintenanceRevisionRequest>,
	): Promise<void> {
		await this.maintenance.remove(params.id, body.revision);
	}
}
