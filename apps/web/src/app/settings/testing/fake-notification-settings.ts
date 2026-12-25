/* oxlint-disable typescript/prefer-readonly-parameter-types -- a story's doubles are mutable */
import { signal } from '@angular/core';
import type { NotificationMode, NotificationSettingsResponse } from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { NotificationSettingsApi } from '#/settings/notification-settings-api';

const OK: ApiResult = { ok: true, value: undefined };

/** What a story or a spec picks; without it the person gets the digest and every save works. */
interface NotificationAnswers {
	/** The state of the server; `null` while the settings load, `'failed'` when they could not. */
	readonly settings?: NotificationSettingsResponse | 'failed' | null;
	readonly save?: ApiResult;
}

const DAILY: NotificationSettingsResponse = { email: 'daily', mailEnabled: true };

/** A stand-in for `NotificationSettingsApi`: no network. `saved` holds the modes it was asked for. */
class FakeNotificationSettingsApi {
	public readonly saved: NotificationMode[] = [];
	private readonly state = signal<NotificationSettingsResponse | null>(DAILY);
	private readonly failed: boolean;

	public readonly settings = {
		error: (): Error | undefined => (this.failed ? new Error('unavailable') : undefined),
		hasValue: (): boolean => this.state() !== null,
		value: (): NotificationSettingsResponse | null => this.state(),
	};

	public constructor(private readonly answers: NotificationAnswers = {}) {
		const { settings = DAILY } = answers;
		this.failed = settings === 'failed';
		this.state.set(settings === 'failed' ? null : settings);
	}

	public async save(email: NotificationMode): Promise<ApiResult> {
		await Promise.resolve();
		this.saved.push(email);
		const answer = this.answers.save ?? OK;
		if (answer.ok) this.state.update((now) => (now === null ? null : { ...now, email }));
		return answer;
	}
}

/**
 * A provider that makes a new double each time the page is created, so every render starts clean.
 *
 * @param answers - The state and the answers.
 * @param onCreate - Called with each double, so the story can read what it received.
 * @returns The provider.
 */
function provideNotificationSettings(
	answers: NotificationAnswers = {},
	onCreate?: (fake: FakeNotificationSettingsApi) => void,
): { provide: typeof NotificationSettingsApi; useFactory: () => FakeNotificationSettingsApi } {
	return {
		provide: NotificationSettingsApi,
		useFactory: () => {
			const fake = new FakeNotificationSettingsApi(answers);
			onCreate?.(fake);
			return fake;
		},
	};
}

export type { NotificationAnswers };
export { FakeNotificationSettingsApi, provideNotificationSettings };
