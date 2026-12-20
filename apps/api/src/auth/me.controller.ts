import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Put } from '@nestjs/common';
import {
	API_PATHS,
	type MeResponse,
	type SetIntroductionRequest,
	type SetLocaleRequest,
	appPermissionsOf,
	isSetupComplete,
	setIntroductionRequestSchema,
	setLocaleRequestSchema,
} from '@wegweiser/shared';

import { AllowDuringSetup, CurrentPrincipal } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { ApiCodeException } from '#/common/api-error';
import { DB, type Db } from '#/db/client';
import { loadPrincipalData } from '#/db/sign-in-methods';
import { createUsersRepository } from '#/db/users-repository';

@Controller()
export class MeController {
	public constructor(@Inject(DB) private readonly db: Db) {}

	// Open during setup: the web app reads from it which setup step the person needs.
	@AllowDuringSetup()
	// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
	@Get(API_PATHS.me.replace(/^\/api\//u, ''))
	public async me(@CurrentPrincipal() principal: Principal): Promise<MeResponse> {
		const data = await loadPrincipalData(this.db, principal.userId);
		// Only if the person was removed after the guard looked them up.
		if (data === null) throw new ApiCodeException(HttpStatus.UNAUTHORIZED, 'unauthenticated');
		return {
			email: data.email,
			id: principal.userId,
			introductionVersion: data.introductionVersion,
			locale: data.locale,
			methods: data.methods,
			name: data.name,
			permissions: appPermissionsOf(data.roles),
			roles: data.roles,
			setupComplete: isSetupComplete(data.methods),
		};
	}

	/**
	 * Sets the signed-in person's language. Only their own: the id comes from the session.
	 *
	 * @param principal - The signed-in person.
	 * @param body - The language, one of `LOCALES`.
	 */
	// Open during setup: the person may pick a language before the setup is done.
	@AllowDuringSetup()
	// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
	@Put(API_PATHS.meLocale.replace(/^\/api\//u, ''))
	@HttpCode(HttpStatus.NO_CONTENT)
	public async setLocale(
		@CurrentPrincipal() principal: Principal,
		@Body({ schema: setLocaleRequestSchema }) body: SetLocaleRequest,
	): Promise<void> {
		await createUsersRepository(this.db).setLocale(principal.userId, body.locale);
	}

	/**
	 * Records that the signed-in person finished or skipped the current introduction. Only their own:
	 * the id comes from the session, never from the body.
	 *
	 * @param principal - The signed-in person.
	 * @param body - The version, only the current one (`INTRODUCTION_VERSION`).
	 */
	// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
	@Put(API_PATHS.meIntroduction.replace(/^\/api\//u, ''))
	@HttpCode(HttpStatus.NO_CONTENT)
	public async setIntroduction(
		@CurrentPrincipal() principal: Principal,
		@Body({ schema: setIntroductionRequestSchema }) body: SetIntroductionRequest,
	): Promise<void> {
		await createUsersRepository(this.db).setIntroductionVersion(principal.userId, body.version);
	}
}
