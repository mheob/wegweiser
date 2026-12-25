import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Put } from '@nestjs/common';
import {
	API_PATHS,
	type NotificationSettingsRequest,
	type NotificationSettingsResponse,
	notificationSettingsRequestSchema,
} from '@wegweiser/shared';

import { CurrentPrincipal } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { DB, type Db } from '#/db/client';
import { getNotificationMode, setNotificationMode } from '#/db/notifications';
import { MAIL_SENDER, type MailSender } from '#/mail/mail-sender';

/** The signed-in person's own notification settings: the id comes from the session. */
// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
@Controller(API_PATHS.notificationSettings.replace(/^\/api\//u, ''))
export class NotificationSettingsController {
	public constructor(
		@Inject(DB) private readonly db: Db,
		@Inject(MAIL_SENDER) private readonly mail: MailSender,
	) {}

	@Get()
	public async read(
		@CurrentPrincipal() principal: Principal,
	): Promise<NotificationSettingsResponse> {
		return {
			email: await getNotificationMode(this.db, principal.userId),
			mailEnabled: this.mail.enabled,
		};
	}

	@Put()
	@HttpCode(HttpStatus.NO_CONTENT)
	public async write(
		@CurrentPrincipal() principal: Principal,
		@Body({ schema: notificationSettingsRequestSchema }) body: NotificationSettingsRequest,
	): Promise<void> {
		await setNotificationMode(this.db, principal.userId, body.email);
	}
}
