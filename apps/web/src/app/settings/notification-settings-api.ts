import { HttpClient, httpResource } from '@angular/common/http';
import { computed, inject, Injectable } from '@angular/core';
import {
	API_PATHS,
	type NotificationMode,
	type NotificationSettingsRequest,
	type NotificationSettingsResponse,
	notificationSettingsResponseSchema,
} from '@wegweiser/shared';

import { type ApiResult, sendRequest } from '#/api/api-result';
import { SessionStore } from '#/auth/session-store';

/** How the signed-in person hears about changes by e-mail. */
@Injectable({ providedIn: 'root' })
export class NotificationSettingsApi {
	private readonly http = inject(HttpClient);
	private readonly session = inject(SessionStore);
	private readonly personId = computed(() => this.session.me()?.id);

	/** Loaded anew for each person: this service outlives a sign-out. */
	public readonly settings = httpResource<NotificationSettingsResponse>(
		() => (this.personId() === undefined ? undefined : API_PATHS.notificationSettings),
		{ parse: (body) => notificationSettingsResponseSchema.parse(body) },
	);

	/**
	 * Saves the mode. The server has taken it once it answers, so `settings` holds it without asking
	 * again.
	 *
	 * @param email - The mode.
	 * @returns Success, or the code of the refusal.
	 */
	public async save(email: NotificationMode): Promise<ApiResult> {
		const body: NotificationSettingsRequest = { email };
		const sent = await sendRequest(this.http.put(API_PATHS.notificationSettings, body));
		if (!sent.ok) return sent;
		if (this.settings.hasValue()) this.settings.set({ ...this.settings.value(), email });
		return { ok: true, value: undefined };
	}
}
