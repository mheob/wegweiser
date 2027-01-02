/* oxlint-disable typescript/prefer-readonly-parameter-types -- the requests hold mutable lists of weeks */
import { Body, Controller, HttpCode, HttpStatus, Inject, Param, Post } from '@nestjs/common';
import {
	API_PATHS,
	type ConfirmWeeksRequest,
	type DropWeeksRequest,
	type IdParam,
	type MaintenanceDetail,
	type ResetWeeksRequest,
	confirmWeeksSchema,
	dropWeeksSchema,
	idParamSchema,
	resetWeeksSchema,
} from '@wegweiser/shared';

import { CurrentPrincipal, RequireAppPermission } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { MaintenanceWeeksService } from '#/maintenance/maintenance-weeks.service';

/** The weeks of the weekly entries: only for Beirat, as `MaintenanceController`. */
@RequireAppPermission('maintenance.manage')
// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
@Controller(API_PATHS.maintenance.replace(/^\/api\//u, ''))
export class MaintenanceWeeksController {
	public constructor(
		@Inject(MaintenanceWeeksService) private readonly weeks: MaintenanceWeeksService,
	) {}

	@Post(':id/weeks/confirm')
	@HttpCode(HttpStatus.OK)
	public async confirm(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: confirmWeeksSchema }) body: Readonly<ConfirmWeeksRequest>,
	): Promise<MaintenanceDetail> {
		return this.weeks.confirm(principal.userId, params.id, body);
	}

	@Post(':id/weeks/drop')
	@HttpCode(HttpStatus.OK)
	public async drop(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: dropWeeksSchema }) body: Readonly<DropWeeksRequest>,
	): Promise<MaintenanceDetail> {
		return this.weeks.drop(principal.userId, params.id, body);
	}

	@Post(':id/weeks/reset')
	@HttpCode(HttpStatus.OK)
	public async reset(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: resetWeeksSchema }) body: Readonly<ResetWeeksRequest>,
	): Promise<MaintenanceDetail> {
		return this.weeks.reset(principal.userId, params.id, body);
	}
}
