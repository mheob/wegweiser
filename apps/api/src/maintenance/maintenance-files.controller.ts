import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Inject,
	Logger,
	Param,
	Post,
	type StreamableFile,
} from '@nestjs/common';
import {
	API_PATHS,
	type CreateAttachmentRequest,
	type IdParam,
	type UploadTicket,
	createAttachmentSchema,
	idParamSchema,
} from '@wegweiser/shared';

import { CurrentPrincipal, RequireAppPermission } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { MaintenanceFilesService } from '#/maintenance/maintenance-files.service';
import { fileAnswer } from '#/storage/file-answer';

/** The files of executions and of confirmed weeks: only for Beirat, as `MaintenanceController`. */
@RequireAppPermission('maintenance.manage')
// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
@Controller(API_PATHS.maintenance.replace(/^\/api\//u, ''))
export class MaintenanceFilesController {
	private readonly logger = new Logger(MaintenanceFilesController.name);

	public constructor(
		@Inject(MaintenanceFilesService) private readonly files: MaintenanceFilesService,
	) {}

	@Post('dates/:id/files')
	public async create(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: createAttachmentSchema }) body: Readonly<CreateAttachmentRequest>,
	): Promise<UploadTicket> {
		return this.files.create(principal.userId, params.id, body);
	}

	@Post('confirmations/:id/files')
	public async createOfWeeks(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: createAttachmentSchema }) body: Readonly<CreateAttachmentRequest>,
	): Promise<UploadTicket> {
		return this.files.createOfWeeks(principal.userId, params.id, body);
	}

	@Post('files/:id/confirm')
	@HttpCode(HttpStatus.NO_CONTENT)
	public async confirm(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<void> {
		await this.files.confirm(principal.userId, params.id);
	}

	@Get('files/:id/file')
	public async download(
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<StreamableFile> {
		return fileAnswer(await this.files.download(params.id), this.logger);
	}

	@Delete('files/:id')
	@HttpCode(HttpStatus.NO_CONTENT)
	public async delete(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<void> {
		await this.files.delete(principal.userId, params.id);
	}
}
