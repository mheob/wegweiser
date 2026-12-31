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
	type CreatedResponse,
	type IdParam,
	type Provider,
	type ProviderListResponse,
	type ProviderTasksResponse,
	idParamSchema,
	providerInputSchema,
	updateProviderSchema,
} from '@wegweiser/shared';

import { CurrentPrincipal, RequireAppPermission } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import type { ProviderFields } from '#/db/providers-repository';
import { ProvidersService } from '#/providers/providers.service';

/** The service providers: only for Beirat and HV, not for an admin without one of these roles. */
@RequireAppPermission('providers.manage')
// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
@Controller(API_PATHS.providers.replace(/^\/api\//u, ''))
export class ProvidersController {
	public constructor(@Inject(ProvidersService) private readonly providers: ProvidersService) {}

	@Get()
	public async list(@CurrentPrincipal() principal: Principal): Promise<ProviderListResponse> {
		return { providers: await this.providers.list(principal) };
	}

	@Post()
	public async create(
		@CurrentPrincipal() principal: Principal,
		@Body({ schema: providerInputSchema }) body: ProviderFields,
	): Promise<CreatedResponse> {
		return { id: await this.providers.create(principal.userId, body) };
	}

	@Get(':id')
	public async detail(@Param({ schema: idParamSchema }) params: IdParam): Promise<Provider> {
		return this.providers.detail(params.id);
	}

	@Get(':id/tasks')
	public async tasks(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<ProviderTasksResponse> {
		return { tasks: await this.providers.tasks(principal, params.id) };
	}

	@Put(':id')
	@HttpCode(HttpStatus.NO_CONTENT)
	public async update(
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: updateProviderSchema }) body: ProviderFields & { readonly revision: number },
	): Promise<void> {
		await this.providers.update(params.id, body, body.revision);
	}

	@Post(':id/archive')
	@HttpCode(HttpStatus.NO_CONTENT)
	public async archive(@Param({ schema: idParamSchema }) params: IdParam): Promise<void> {
		await this.providers.archive(params.id);
	}

	@Post(':id/restore')
	@HttpCode(HttpStatus.NO_CONTENT)
	public async restore(@Param({ schema: idParamSchema }) params: IdParam): Promise<void> {
		await this.providers.restore(params.id);
	}

	@Delete(':id')
	@HttpCode(HttpStatus.NO_CONTENT)
	public async remove(@Param({ schema: idParamSchema }) params: IdParam): Promise<void> {
		await this.providers.remove(params.id);
	}
}
