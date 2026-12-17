import { Controller, Get, HttpStatus, Inject } from '@nestjs/common';
import {
	API_PATHS,
	type MeResponse,
	appPermissionsOf,
	formOfAddress,
	isSetupComplete,
} from '@wegweiser/shared';

import { AllowDuringSetup, CurrentPrincipal } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { ApiCodeException } from '#/common/api-error';
import { DB, type Db } from '#/db/client';
import { loadPrincipalData } from '#/db/sign-in-methods';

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
			formOfAddress: formOfAddress(data.roles),
			id: principal.userId,
			methods: data.methods,
			name: data.name,
			permissions: appPermissionsOf(data.roles),
			roles: data.roles,
			setupComplete: isSetupComplete(data.methods),
		};
	}
}
