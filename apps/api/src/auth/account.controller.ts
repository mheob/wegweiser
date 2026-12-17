import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Req } from '@nestjs/common';
import {
	API_PATHS,
	type CreatePasswordRequest,
	createPasswordRequestSchema,
} from '@wegweiser/shared';
import { isAPIError } from 'better-auth/api';
import { fromNodeHeaders } from 'better-auth/node';
import type { Request } from 'express';

import { AUTH, type Auth } from '#/auth/auth';
import { AllowDuringSetup, CurrentPrincipal } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { ApiCodeException } from '#/common/api-error';
import { DB, type Db } from '#/db/client';
import { isUniqueViolation } from '#/db/errors';
import { ONE_ACCOUNT_PER_PROVIDER } from '#/db/schema';
import { loadPrincipalData } from '#/db/sign-in-methods';

// Better Auth's code when the person already has a password.
const PASSWORD_ALREADY_SET = 'PASSWORD_ALREADY_SET';

/**
 * @param error - What Better Auth's `setPassword` threw.
 * @returns The app's answer for the cases a client can cause, otherwise the error itself.
 */
function setPasswordError(error: unknown): unknown {
	// Stored by another request between Better Auth's check and its insert: the unique constraint.
	if (isUniqueViolation(error, ONE_ACCOUNT_PER_PROVIDER)) {
		return new ApiCodeException(HttpStatus.CONFLICT, 'password_exists');
	}
	if (!isAPIError(error)) return error;
	// Stored by another request between the check of `createPassword` and Better Auth's.
	if (error.body?.code === PASSWORD_ALREADY_SET) {
		return new ApiCodeException(HttpStatus.CONFLICT, 'password_exists');
	}
	// The session ended since the guard read it.
	if (error.status === 'UNAUTHORIZED') {
		return new ApiCodeException(HttpStatus.UNAUTHORIZED, 'unauthenticated');
	}
	return error;
}

/** The signed-in person's own sign-in methods, where Better Auth has no route of its own. */
@Controller()
export class AccountController {
	public constructor(
		@Inject(AUTH) private readonly auth: Auth,
		@Inject(DB) private readonly db: Db,
	) {}

	/**
	 * Creates the person's first password. Changing it later is Better Auth's `/change-password`,
	 * which needs the current one.
	 *
	 * @param principal - The signed-in person.
	 * @param body - The new password.
	 * @param request - The request, whose session cookie Better Auth reads again.
	 * @throws {ApiCodeException} 409 `password_exists` when the person already has a password.
	 */
	// Open during setup: the password is one of the setup's steps.
	@AllowDuringSetup()
	// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
	@Post(API_PATHS.accountPassword.replace(/^\/api\//u, ''))
	@HttpCode(HttpStatus.NO_CONTENT)
	public async createPassword(
		@CurrentPrincipal() principal: Principal,
		@Body({ schema: createPasswordRequestSchema }) body: CreatePasswordRequest,
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Express' request
		@Req() request: Request,
	): Promise<void> {
		const data = await loadPrincipalData(this.db, principal.userId);
		if (data?.methods.password === true) {
			throw new ApiCodeException(HttpStatus.CONFLICT, 'password_exists');
		}
		try {
			// A server-only route of Better Auth: no client can call it directly.
			await this.auth.api.setPassword({
				body: { newPassword: body.password },
				headers: fromNodeHeaders(request.headers),
			});
		} catch (error) {
			throw setPasswordError(error);
		}
	}
}
