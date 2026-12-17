import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Locale, MessageKey } from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { LanguageChoice } from '#/i18n/language-choice';
import { LanguageFieldset } from '#/i18n/language-fieldset';
import { TPipe } from '#/i18n/t-pipe';
import { SettingsStore, type TextSize, type ThemePreference } from '#/settings/settings-store';

/** The settings: the language, and the theme and text size of this device. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [LanguageFieldset, RouterLink, TPipe],
	selector: 'app-settings-page',
	styleUrl: './settings-page.css',
	templateUrl: './settings-page.html',
})
export class SettingsPage {
	protected readonly settings = inject(SettingsStore);
	protected readonly i18n = inject(I18n);
	private readonly languageChoice = inject(LanguageChoice);

	/** Whether the last choice of the language failed. */
	protected readonly languageFailed = signal(false);

	protected readonly themes: readonly { labelKey: MessageKey; value: ThemePreference }[] = [
		{ labelKey: 'settings.theme.system', value: 'system' },
		{ labelKey: 'settings.theme.light', value: 'light' },
		{ labelKey: 'settings.theme.dark', value: 'dark' },
	];

	protected readonly textSizes: readonly { labelKey: MessageKey; value: TextSize }[] = [
		{ labelKey: 'settings.textSize.normal', value: 'normal' },
		{ labelKey: 'settings.textSize.large', value: 'large' },
	];

	/**
	 * @param locale - The language the person picked.
	 */
	protected async chooseLanguage(locale: Locale): Promise<void> {
		this.languageFailed.set(!(await this.languageChoice.choose(locale)));
	}
}
