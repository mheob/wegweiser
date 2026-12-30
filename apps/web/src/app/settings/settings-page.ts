import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { MessageKey } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { SignOut } from '#/auth/sign-out';
import { LanguageSwitch } from '#/i18n/language-switch';
import { TPipe } from '#/i18n/t-pipe';
import { NotificationSettings } from '#/settings/notification-settings';
import { SettingsStore, type TextSize, type ThemePreference } from '#/settings/settings-store';

/** The settings: the language, the theme and text size of this device, and the notifications. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [LanguageSwitch, NotificationSettings, RouterLink, TPipe],
	selector: 'app-settings-page',
	styleUrl: './settings-page.css',
	templateUrl: './settings-page.html',
})
export class SettingsPage {
	private readonly leaving = inject(SignOut);
	protected readonly session = inject(SessionStore);

	protected readonly settings = inject(SettingsStore);

	protected readonly themes: readonly { labelKey: MessageKey; value: ThemePreference }[] = [
		{ labelKey: 'settings.theme.system', value: 'system' },
		{ labelKey: 'settings.theme.light', value: 'light' },
		{ labelKey: 'settings.theme.dark', value: 'dark' },
	];

	protected readonly textSizes: readonly { labelKey: MessageKey; value: TextSize }[] = [
		{ labelKey: 'settings.textSize.normal', value: 'normal' },
		{ labelKey: 'settings.textSize.large', value: 'large' },
	];

	protected async signOut(): Promise<void> {
		await this.leaving.request();
	}
}
