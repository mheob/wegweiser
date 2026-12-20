import { Controller, Get, Inject } from '@nestjs/common';
import { API_PATHS, type ContactResponse } from '@wegweiser/shared';

import { Public } from '#/auth/decorators';
import { APP_CONFIG, type AppConfig } from '#/config';

@Controller()
export class ContactController {
	public constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

	// Public: the signed-out help shows the contact address; it is a role address, nothing else is returned.
	@Public()
	// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
	@Get(API_PATHS.contact.replace(/^\/api\//u, ''))
	public contact(): ContactResponse {
		return { contactEmail: this.config.identity.contactEmail };
	}
}
