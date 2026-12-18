import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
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

	/** Whether the last choice of the language failed: nothing changed. */
	private readonly languageFailed = signal(false);
	/** The language the server holds although its file could not be loaded; `null` otherwise. */
	private readonly languageNotShown = signal<Locale | null>(null);

	/**
	 * The text of the problem with the last choice of the language, or `null`. A language that is
	 * saved but could not be loaded is a problem only while the page does not show it: the session
	 * reload after the choice tries again, and the text goes away once it works.
	 */
	protected readonly languageProblem = computed<MessageKey | null>(() => {
		if (this.languageFailed()) return 'settings.language.failed';
		const notShown = this.languageNotShown();
		return notShown !== null && notShown !== this.i18n.locale()
			? 'settings.language.notShown'
			: null;
	});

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
		const result = await this.languageChoice.choose(locale);
		this.languageFailed.set(result === 'failed');
		this.languageNotShown.set(result === 'saved-not-shown' ? locale : null);
	}
}
