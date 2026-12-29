import { Body, Controller, HttpCode, HttpStatus, Inject, Param, Patch, Post } from '@nestjs/common';
import {
	API_PATHS,
	type CreateSectionRequest,
	type CreatedResponse,
	type DeleteSectionRequest,
	type IdParam,
	type UpdateSectionRequest,
	createSectionSchema,
	deleteSectionSchema,
	idParamSchema,
	updateSectionSchema,
} from '@wegweiser/shared';

import { CurrentPrincipal } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { ProjectsService } from '#/projects/projects.service';

// The global prefix `api` (configure-app.ts) adds the first segment of the shared paths.
const PROJECTS = API_PATHS.projects.replace(/^\/api\//u, '');
const SECTIONS = API_PATHS.sections.replace(/^\/api\//u, '');

/**
 * The sections of a project. No route needs an app permission: the service checks the person's
 * level in the section's project (`ProjectAccess`).
 */
@Controller()
export class SectionsController {
	public constructor(@Inject(ProjectsService) private readonly projects: ProjectsService) {}

	@Post(`${PROJECTS}/:id/sections`)
	public async create(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: createSectionSchema }) body: CreateSectionRequest,
	): Promise<CreatedResponse> {
		return { id: await this.projects.createSection(principal, params.id, body.name) };
	}

	@Patch(`${SECTIONS}/:id`)
	@HttpCode(HttpStatus.NO_CONTENT)
	public async update(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: updateSectionSchema }) body: UpdateSectionRequest,
	): Promise<void> {
		await this.projects.updateSection(principal, params.id, body);
	}

	@Post(`${SECTIONS}/:id/delete`)
	@HttpCode(HttpStatus.NO_CONTENT)
	public async delete(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: deleteSectionSchema }) body: DeleteSectionRequest,
	): Promise<void> {
		await this.projects.deleteSection(principal, params.id, body.moveTo);
	}
}
