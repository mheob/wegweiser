import { applicationConfig } from '@storybook/angular-vite';
import { LOCALE_NAMES, type Locale } from '@wegweiser/shared';
import { expect, userEvent } from 'storybook/test';

import { LanguageChoice, type LanguageChoiceResult } from '#/i18n/language-choice';
import { LanguageSwitch } from '#/i18n/language-switch';
import { OFFERED_LOCALES_TOKEN } from '#/i18n/offered-locales';
import { StubLanguageChoice } from '#/i18n/testing/stub-language-choice';
import preview from '#storybook/preview';
import { storyLanguage, t } from '#storybook/translate';

/**
 * The providers of the switch for a story: two languages, and a choice that always comes to one
 * result.
 *
 * @param result - What every choice comes to.
 * @returns The application config.
 */
function choosing(result: LanguageChoiceResult): ReturnType<typeof applicationConfig> {
	return applicationConfig({
		providers: [
			{ provide: OFFERED_LOCALES_TOKEN, useValue: ['de', 'en'] },
			{ provide: LanguageChoice, useFactory: () => new StubLanguageChoice(result) },
		],
	});
}

/** @returns The language the story does not run in. */
function otherLanguage(): Locale {
	return storyLanguage() === 'de' ? 'en' : 'de';
}

const meta = preview.meta({
	component: LanguageSwitch,
	title: 'I18n/Language switch',
});

export const Default = meta.story({
	decorators: [choosing('applied')],
	async play({ canvas }) {
		await expect(canvas.getByRole('group', { name: t('settings.language.legend') })).toBeVisible();
		await userEvent.click(canvas.getByRole('radio', { name: LOCALE_NAMES[otherLanguage()] }));
		// A choice that works shows no problem.
		await expect(canvas.queryByRole('alert')).toBeNull();
	},
});

export const ChoiceFailed = meta.story({
	decorators: [choosing('failed')],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('radio', { name: LOCALE_NAMES[otherLanguage()] }));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('settings.language.failed'));
		// The radios show the language in use, not the refused pick.
		await expect(canvas.getByRole('radio', { name: LOCALE_NAMES[storyLanguage()] })).toBeChecked();
	},
});

export const SavedButNotShown = meta.story({
	decorators: [choosing('saved-not-shown')],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('radio', { name: LOCALE_NAMES[otherLanguage()] }));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			t('settings.language.notShown'),
		);
	},
});
