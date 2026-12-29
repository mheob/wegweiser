import {
	Body,
	Controller,
	Get,
	HttpCode,
	HttpStatus,
	Inject,
	Param,
	Patch,
	Post,
	Put,
} from '@nestjs/common';
import {
	API_PATHS,
	type AccessLevel,
	type CreateProjectRequest,
	type CreatedResponse,
	type IdParam,
	type ProjectDetail,
	type ProjectHistoryResponse,
	type ProjectListResponse,
	type ProjectPeopleResponse,
	type RenameProjectRequest,
	type RightsResponse,
	type Role,
	createProjectSchema,
	idParamSchema,
	renameProjectSchema,
	setRightsSchema,
} from '@wegweiser/shared';

import { CurrentPrincipal, RequireAppPermission } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { ProjectsService } from '#/projects/projects.service';

/** The rights as their schema parses them, to read only. */
interface RightsBody {
	readonly people: readonly { readonly id: string; readonly level: AccessLevel }[];
	readonly roles: Readonly<Partial<Record<Role, AccessLevel | null>>>;
}

/**
 * Projects and their rights. No route needs an app permission except creating: the service checks
 * the person's level in the project (`ProjectAccess`).
 */
// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
@Controller(API_PATHS.projects.replace(/^\/api\//u, ''))
export class ProjectsController {
	public constructor(@Inject(ProjectsService) private readonly projects: ProjectsService) {}

	@Get()
	public async list(@CurrentPrincipal() principal: Principal): Promise<ProjectListResponse> {
		return { projects: await this.projects.list(principal) };
	}

	@RequireAppPermission('projects.create')
	@Post()
	public async create(
		@CurrentPrincipal() principal: Principal,
		@Body({ schema: createProjectSchema }) body: CreateProjectRequest,
	): Promise<CreatedResponse> {
		return { id: await this.projects.create(principal, body.name) };
	}

	@Get(':id')
	public async detail(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<ProjectDetail> {
		return this.projects.detail(principal, params.id);
	}

	@Patch(':id')
	@HttpCode(HttpStatus.NO_CONTENT)
	public async rename(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: renameProjectSchema }) body: RenameProjectRequest,
	): Promise<void> {
		await this.projects.rename(principal, params.id, body.name);
	}

	@Post(':id/archive')
	@HttpCode(HttpStatus.NO_CONTENT)
	public async archive(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<void> {
		await this.projects.archive(principal, params.id);
	}

	@Post(':id/restore')
	@HttpCode(HttpStatus.NO_CONTENT)
	public async restore(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<void> {
		await this.projects.restore(principal, params.id);
	}

	@Get(':id/rights')
	public async rights(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<RightsResponse> {
		return this.projects.rights(principal, params.id);
	}

	@Put(':id/rights')
	@HttpCode(HttpStatus.NO_CONTENT)
	public async setRights(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: setRightsSchema }) body: RightsBody,
	): Promise<void> {
		await this.projects.setRights(principal, params.id, body);
	}

	@Get(':id/rights/candidates')
	public async rightsCandidates(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<ProjectPeopleResponse> {
		return { people: await this.projects.rightsCandidates(principal, params.id) };
	}

	@Get(':id/people')
	public async people(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<ProjectPeopleResponse> {
		return { people: await this.projects.people(principal, params.id) };
	}

	@Get(':id/history')
	public async history(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<ProjectHistoryResponse> {
		return { entries: await this.projects.history(principal, params.id) };
	}
}
