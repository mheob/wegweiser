import {
	type CanActivate,
	type ExecutionContext,
	HttpStatus,
	Inject,
	Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasAppPermission, isSetupComplete } from '@wegweiser/shared';
import { isAPIError } from 'better-auth/api';
import { fromNodeHeaders } from 'better-auth/node';
import type { Request, Response } from 'express';

import { AUTH, type Auth } from '#/auth/auth';
import { type RouteAccess, routeAccess } from '#/auth/decorators';
import type { Principal, PrincipalRequest } from '#/auth/principal';
import { ApiCodeException } from '#/common/api-error';
import { DB, type Db } from '#/db/client';
import { loadPrincipalData } from '#/db/sign-in-methods';

/**
 * Denies every Nest route by default. It skips `@Public()` routes; every other route needs a session
 * of an active person (401 `unauthenticated`) whose setup is complete unless the route is
 * `@AllowDuringSetup()` (403 `setup_required`), and the route's app permission (403 `forbidden`).
 * Then it sets `request.principal`.
 */
@Injectable()
export class SessionGuard implements CanActivate {
	public constructor(
		@Inject(AUTH) private readonly auth: Auth,
		@Inject(DB) private readonly db: Db,
		@Inject(Reflector) private readonly reflector: Reflector,
	) {}

	public async canActivate(context: ExecutionContext): Promise<boolean> {
		const access = routeAccess(this.reflector, context);
		if (access.isPublic) return true;
		const http = context.switchToHttp();
		const request = http.getRequest<PrincipalRequest>();
		const userId = await this.sessionUserId(request, http.getResponse<Response>());
		request.principal = await this.principal(userId, access);
		return true;
	}

	/**
	 * Reads the request's session through Better Auth.
	 *
	 * @param request - The request with the session cookie.
	 * @param response - The response, which gets Better Auth's cookies.
	 * @returns The id of the session's person.
	 * @throws {ApiCodeException} 401 `unauthenticated` without a valid session, also when Better Auth
	 *   refuses the session itself: it does so when the session is deleted while it renews it, for
	 *   example by a deactivation at that moment. Any other error stays an internal error.
	 */
	private async sessionUserId(request: Request, response: Response): Promise<string> {
		try {
			const { headers, response: session } = await this.auth.api.getSession({
				headers: fromNodeHeaders(request.headers),
				returnHeaders: true,
			});
			// Better Auth renews the session cookie along the way, or clears an expired one. Without the
			// renewed cookie the browser keeps the old expiry, and the session ends early. Appended, so
			// no other cookie of the response is lost; `getSetCookie` keeps each cookie whole.
			for (const cookie of headers.getSetCookie()) response.append('Set-Cookie', cookie);
			if (session === null) throw new ApiCodeException(HttpStatus.UNAUTHORIZED, 'unauthenticated');
			return session.user.id;
		} catch (error) {
			if (isAPIError(error) && error.status === 'UNAUTHORIZED') {
				throw new ApiCodeException(HttpStatus.UNAUTHORIZED, 'unauthenticated');
			}
			throw error;
		}
	}

	/**
	 * Checks the person against what the route allows.
	 *
	 * @param userId - The session's person.
	 * @param access - What the route allows.
	 * @returns The principal of the request.
	 * @throws {ApiCodeException} 401 `unauthenticated` for a deactivated or removed person, 403
	 *   `setup_required` while the setup is open, 403 `forbidden` without the route's app permission.
	 */
	private async principal(userId: string, access: RouteAccess): Promise<Principal> {
		const data = await loadPrincipalData(this.db, userId);
		if (data === null || data.deactivated) {
			throw new ApiCodeException(HttpStatus.UNAUTHORIZED, 'unauthenticated');
		}
		const setupComplete = isSetupComplete(data.methods);
		if (!setupComplete && !access.allowDuringSetup) {
			throw new ApiCodeException(HttpStatus.FORBIDDEN, 'setup_required');
		}
		if (access.permission !== undefined && !hasAppPermission(data.roles, access.permission)) {
			throw new ApiCodeException(HttpStatus.FORBIDDEN, 'forbidden');
		}
		return { roles: data.roles, setupComplete, userId };
	}
}
