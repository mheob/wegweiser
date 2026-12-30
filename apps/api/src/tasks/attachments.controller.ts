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
	StreamableFile,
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
import { logError } from '#/common/error-log';
import { AttachmentsService } from '#/tasks/attachments.service';
import { contentDisposition } from '#/tasks/content-disposition';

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

	/**
	 * `nosniff` and `no-store` come with every answer of the api (`security-headers.ts`).
	 *
	 * @param principal - The signed-in person.
	 * @param params - The attachment's id.
	 * @returns The file, to save and never to show.
	 */
	@Get(`${ATTACHMENTS}/:id/file`)
	public async download(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<StreamableFile> {
		const { contentType, name, size, stream } = await this.attachments.download(
			principal,
			params.id,
		);
		const file = new StreamableFile(stream, {
			disposition: contentDisposition(name),
			length: size,
			type: contentType,
		});
		// Nest's own logger would print the error's message, which holds the file's path.
		// oxlint-disable-next-line promise/prefer-await-to-callbacks, typescript/prefer-readonly-parameter-types -- Nest's hook for a stream's error
		return file.setErrorLogger((error) => {
			logError(this.logger, 'Sending an attachment failed', error);
		});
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
