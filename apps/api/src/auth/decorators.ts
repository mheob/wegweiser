import {
	type CustomDecorator,
	type ExecutionContext,
	SetMetadata,
	createParamDecorator,
} from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { AppPermission } from '@wegweiser/shared';

import type { Principal, PrincipalRequest } from '#/auth/principal';

// Every Nest route needs a signed-in person whose setup is complete, unless it carries one of the
// exceptions below. Each use of `@Public()` or `@AllowDuringSetup()` gets a one-line comment that
// says why.

const PUBLIC = 'wegweiser:public';
const ALLOW_DURING_SETUP = 'wegweiser:allow-during-setup';
const APP_PERMISSION = 'wegweiser:app-permission';

/**
 * Opens a route, or every route of a controller, to requests without a session. The origin check
 * still applies to writes.
 *
 * @returns The decorator.
 */
export function Public(): CustomDecorator {
	return SetMetadata(PUBLIC, true);
}

/**
 * Opens a route, or every route of a controller, to a signed-in person whose setup is still open.
 *
 * @returns The decorator.
 */
export function AllowDuringSetup(): CustomDecorator {
	return SetMetadata(ALLOW_DURING_SETUP, true);
}

/**
 * Lets only people with an app permission reach a route, or every route of a controller. The
 * others get 403 `forbidden`.
 *
 * @param permission - The permission the route needs.
 * @returns The decorator.
 */
export function RequireAppPermission(permission: AppPermission): CustomDecorator {
	return SetMetadata(APP_PERMISSION, permission);
}

/** The signed-in person of the request, as a route parameter. Not for `@Public()` routes. */
export const CurrentPrincipal = createParamDecorator(
	(_data: unknown, context: ExecutionContext): Principal => {
		const { principal } = context.switchToHttp().getRequest<PrincipalRequest>();
		// A programming error, never a client's: the route is `@Public()`, so no guard set it.
		if (principal === undefined) throw new Error('CurrentPrincipal on a route without a session');
		return principal;
	},
);

/** What the decorators above say about the route a request is for. */
export interface RouteAccess {
	readonly isPublic: boolean;
	readonly allowDuringSetup: boolean;
	readonly permission: AppPermission | undefined;
}

/**
 * Reads the decorators of the route and of its controller; the route's own value wins.
 *
 * @param reflector - Nest's reflector.
 * @param context - The request's execution context.
 * @returns What the route allows.
 */
export function routeAccess(reflector: Reflector, context: ExecutionContext): RouteAccess {
	const targets = [context.getHandler(), context.getClass()];
	return {
		allowDuringSetup:
			reflector.getAllAndOverride<boolean | undefined>(ALLOW_DURING_SETUP, targets) === true,
		isPublic: reflector.getAllAndOverride<boolean | undefined>(PUBLIC, targets) === true,
		permission: reflector.getAllAndOverride<AppPermission | undefined>(APP_PERMISSION, targets),
	};
}
