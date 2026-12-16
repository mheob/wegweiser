import { Controller, Get, Inject } from '@nestjs/common';
import { API_PATHS, type IdentityResponse } from '@wegweiser/shared';

import { APP_CONFIG, type AppConfig } from '#/config';

@Controller()
export class IdentityController {
	public constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

	// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
	@Get(API_PATHS.identity.replace(/^\/api\//u, ''))
	public identity(): IdentityResponse {
		const { address, contactEmail, logoAlt } = this.config.identity;
		return { address, contactEmail, logoAlt };
	}
}
