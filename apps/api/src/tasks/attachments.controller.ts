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
	createAttachmentSchema,
	type IdParam,
	idParamSchema,
	type UploadTicket,
} from '@wegweiser/shared';

import { CurrentPrincipal } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { fileAnswer } from '#/storage/file-answer';
import { AttachmentsService } from '#/tasks/attachments.service';

// The global prefix `api` (configure-app.ts) adds the first segment of the shared paths.
const ATTACHMENTS = API_PATHS.attachments.replace(/^\/api\//u, '');
const TASKS = API_PATHS.tasks.replace(/^\/api\//u, '');

/**
 * The files of tasks. No route needs an app permission: the service checks the person's level in
 * the task's project (`ProjectAccess`).
 */
@Controller()
export class AttachmentsController {
	private readonly logger = new Logger(AttachmentsController.name);

	public constructor(
		@Inject(AttachmentsService) private readonly attachments: AttachmentsService,
	) {}

	@Post(`${TASKS}/:id/attachments`)
	public async create(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: createAttachmentSchema }) body: Readonly<CreateAttachmentRequest>,
	): Promise<UploadTicket> {
		return this.attachments.create(principal, params.id, body);
	}

	@Post(`${ATTACHMENTS}/:id/confirm`)
	@HttpCode(HttpStatus.NO_CONTENT)
	public async confirm(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<void> {
		await this.attachments.confirm(principal, params.id);
	}

	@Get(`${ATTACHMENTS}/:id/file`)
	public async download(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<StreamableFile> {
		return fileAnswer(await this.attachments.download(principal, params.id), this.logger);
	}

	@Delete(`${ATTACHMENTS}/:id`)
	@HttpCode(HttpStatus.NO_CONTENT)
	public async delete(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<void> {
		await this.attachments.delete(principal, params.id);
	}
}
