import {
	Body,
	Controller,
	Delete,
	HttpCode,
	HttpStatus,
	Inject,
	Param,
	Patch,
	Post,
} from '@nestjs/common';
import {
	API_PATHS,
	createCommentSchema,
	type CreateCommentRequest,
	type CreatedResponse,
	type IdParam,
	idParamSchema,
	updateCommentSchema,
	type UpdateCommentRequest,
} from '@wegweiser/shared';

import { CurrentPrincipal } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { CommentsService } from '#/tasks/comments.service';

// The global prefix `api` (configure-app.ts) adds the first segment of the shared paths.
const COMMENTS = API_PATHS.comments.replace(/^\/api\//u, '');
const TASKS = API_PATHS.tasks.replace(/^\/api\//u, '');

/**
 * The comments on tasks. No route needs an app permission: the service checks the person's level in
 * the task's project (`ProjectAccess`).
 */
@Controller()
export class CommentsController {
	public constructor(@Inject(CommentsService) private readonly comments: CommentsService) {}

	@Post(`${TASKS}/:id/comments`)
	public async create(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the document types are mutable arrays
		@Body({ schema: createCommentSchema }) body: CreateCommentRequest,
	): Promise<CreatedResponse> {
		return { id: await this.comments.create(principal, params.id, body.body) };
	}

	@Patch(`${COMMENTS}/:id`)
	@HttpCode(HttpStatus.NO_CONTENT)
	public async update(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the document types are mutable arrays
		@Body({ schema: updateCommentSchema }) body: UpdateCommentRequest,
	): Promise<void> {
		await this.comments.update(principal, params.id, body.body);
	}

	@Delete(`${COMMENTS}/:id`)
	@HttpCode(HttpStatus.NO_CONTENT)
	public async delete(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<void> {
		await this.comments.delete(principal, params.id);
	}
}
