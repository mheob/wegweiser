import {
	Body,
	Controller,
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
	type AnonymizeRequest,
	type InvitationLinkResponse,
	type InviteRequest,
	type PersonListResponse,
	type Role,
	type SetRolesRequest,
	type UserIdParam,
	anonymizeRequestSchema,
	inviteRequestSchema,
	setRolesRequestSchema,
	userIdParamSchema,
} from '@wegweiser/shared';

import { CurrentPrincipal, RequireAppPermission } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { UsersService } from '#/users/users.service';

/** A request body with roles, as its schema parses it, to read only. */
type ReadonlyBody<T extends { roles: Role[] }> = Readonly<Omit<T, 'roles'>> & {
	readonly roles: readonly Role[];
};

/** The people administration: only for people who may manage people (Admin). */
@RequireAppPermission('users.manage')
// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
@Controller(API_PATHS.users.replace(/^\/api\//u, ''))
export class UsersController {
	public constructor(@Inject(UsersService) private readonly users: UsersService) {}

	@Get()
	public async list(): Promise<PersonListResponse> {
		return { people: await this.users.list() };
	}

	@Post()
	public async invite(
		@CurrentPrincipal() principal: Principal,
		@Body({ schema: inviteRequestSchema }) body: ReadonlyBody<InviteRequest>,
	): Promise<InvitationLinkResponse> {
		return this.users.invite(principal.userId, body);
	}

	@Put(':id/roles')
	@HttpCode(HttpStatus.NO_CONTENT)
	public async setRoles(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: userIdParamSchema }) params: UserIdParam,
		@Body({ schema: setRolesRequestSchema }) body: ReadonlyBody<SetRolesRequest>,
	): Promise<void> {
		await this.users.setRoles(principal.userId, params.id, body.roles);
	}

	@Post(':id/reset')
	public async resetAccess(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: userIdParamSchema }) params: UserIdParam,
	): Promise<InvitationLinkResponse> {
		return this.users.resetAccess(principal.userId, params.id);
	}

	@Post(':id/deactivate')
	@HttpCode(HttpStatus.NO_CONTENT)
	public async deactivate(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: userIdParamSchema }) params: UserIdParam,
	): Promise<void> {
		await this.users.deactivate(principal.userId, params.id);
	}

	@Post(':id/reactivate')
	public async reactivate(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: userIdParamSchema }) params: UserIdParam,
	): Promise<InvitationLinkResponse> {
		return this.users.reactivate(principal.userId, params.id);
	}

	@Post(':id/anonymize')
	@HttpCode(HttpStatus.NO_CONTENT)
	public async anonymize(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: userIdParamSchema }) params: UserIdParam,
		@Body({ schema: anonymizeRequestSchema }) body: AnonymizeRequest,
	): Promise<void> {
		await this.users.anonymize(principal.userId, params.id, body.reason);
	}
}
