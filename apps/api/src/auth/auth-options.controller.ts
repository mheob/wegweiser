import { Controller, Get, Inject } from '@nestjs/common';
import { API_PATHS, type AuthOptionsResponse, SSO_PROVIDERS } from '@wegweiser/shared';

import { Public } from '#/auth/decorators';
import { APP_CONFIG, type AppConfig } from '#/config';

@Controller()
export class AuthOptionsController {
	public constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

	// Public: the sign-in page asks which SSO buttons to show before anyone is signed in.
	@Public()
	// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
	@Get(API_PATHS.authOptions.replace(/^\/api\//u, ''))
	public authOptions(): AuthOptionsResponse {
		return { sso: SSO_PROVIDERS.filter((provider) => this.config.sso[provider] !== undefined) };
	}
}
