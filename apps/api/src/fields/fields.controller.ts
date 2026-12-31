import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Inject,
	Param,
	Patch,
	Post,
} from '@nestjs/common';
import {
	API_PATHS,
	type CreatedResponse,
	type CreateFieldRequest,
	type CreateOptionRequest,
	type DeleteUsedRequest,
	type IdParam,
	type ProjectFieldsResponse,
	type UpdateFieldRequest,
	createFieldSchema,
	createOptionSchema,
	deleteUsedSchema,
	idParamSchema,
	updateFieldSchema,
} from '@wegweiser/shared';

import { CurrentPrincipal } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { FieldsService } from '#/fields/fields.service';

// The global prefix `api` (configure-app.ts) adds the first segment of the shared paths.
const PROJECTS = API_PATHS.projects.replace(/^\/api\//u, '');
const FIELDS = API_PATHS.fields.replace(/^\/api\//u, '');
const OPTIONS = API_PATHS.fieldOptions.replace(/^\/api\//u, '');

/**
 * The fields of a project and the options of its choice fields. No route needs an app permission:
 * the service checks the person's level in the project (`ProjectAccess`).
 */
@Controller()
export class FieldsController {
	public constructor(@Inject(FieldsService) private readonly fields: FieldsService) {}

	@Get(`${PROJECTS}/:id/fields`)
	public async list(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<ProjectFieldsResponse> {
		return { fields: await this.fields.list(principal, params.id) };
	}

	@Post(`${PROJECTS}/:id/fields`)
	public async create(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: createFieldSchema }) body: CreateFieldRequest,
	): Promise<CreatedResponse> {
		return { id: await this.fields.create(principal, params.id, body) };
	}

	@Patch(`${FIELDS}/:id`)
	@HttpCode(HttpStatus.NO_CONTENT)
	public async update(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: updateFieldSchema }) body: UpdateFieldRequest,
	): Promise<void> {
		await this.fields.update(principal, params.id, body);
	}

	@Delete(`${FIELDS}/:id`)
	@HttpCode(HttpStatus.NO_CONTENT)
	public async delete(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: deleteUsedSchema }) body: DeleteUsedRequest,
	): Promise<void> {
		await this.fields.delete(principal, params.id, body.used);
	}

	@Post(`${FIELDS}/:id/options`)
	public async createOption(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: createOptionSchema }) body: CreateOptionRequest,
	): Promise<CreatedResponse> {
		return { id: await this.fields.createOption(principal, params.id, body.name) };
	}

	@Patch(`${OPTIONS}/:id`)
	@HttpCode(HttpStatus.NO_CONTENT)
	public async updateOption(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: updateFieldSchema }) body: UpdateFieldRequest,
	): Promise<void> {
		await this.fields.updateOption(principal, params.id, body);
	}

	@Delete(`${OPTIONS}/:id`)
	@HttpCode(HttpStatus.NO_CONTENT)
	public async deleteOption(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: deleteUsedSchema }) body: DeleteUsedRequest,
	): Promise<void> {
		await this.fields.deleteOption(principal, params.id, body.used);
	}
}
