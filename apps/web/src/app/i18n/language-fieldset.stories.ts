import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, userEvent } from 'storybook/test';

import { LanguageFieldset } from '#/i18n/language-fieldset';
import { OFFERED_LOCALES_TOKEN } from '#/i18n/offered-locales';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import preview from '#storybook/preview';
import { storyLanguage, t } from '#storybook/translate';

const meta = preview.meta({
	// oxlint-disable-next-line typescript/strict-void-return -- Storybook binds the spy as the output handler
	args: { picked: fn(), value: 'de' },
	component: LanguageFieldset,
	decorators: [applicationConfig({ providers: [{ provide: SETTINGS_STORAGE, useValue: null }] })],
	title: 'I18n/Language fieldset',
});

export const TwoLanguages = meta.story({
	decorators: [
		applicationConfig({ providers: [{ provide: OFFERED_LOCALES_TOKEN, useValue: ['de', 'en'] }] }),
	],
	async play({ args, canvas }) {
		const german = canvas.getByRole('radio', { name: 'Deutsch' });
		const english = canvas.getByRole('radio', { name: 'English' });

		await expect(canvas.getByRole('group', { name: t('settings.language.legend') })).toBeVisible();
		await expect(german).toBeChecked();
		// A language name is written in its own language.
		await expect(english.closest('[lang]')).toHaveAttribute('lang', 'en');
		await expect(german.closest('[lang]')).toHaveAttribute('lang', 'de');

		await userEvent.click(english);

		await expect(args.picked).toHaveBeenCalledExactlyOnceWith('en');
		// The page decides whether the pick applies; until then the radios show the language in use.
		await expect(german).toBeChecked();
		await expect(english).not.toBeChecked();
	},
});

export const LegendInTheProjectLanguage = meta.story({
	decorators: [
		applicationConfig({ providers: [{ provide: OFFERED_LOCALES_TOKEN, useValue: ['de', 'en'] }] }),
	],
	async play({ canvas }) {
		// Anchored outside `t()`: the page and `t()` share the story language, so they would agree on a
		// wrong one. The define of the project does not go through them.
		await expect(document.documentElement.lang).toBe(storyLanguage());
		// The page renders in the language of the running project, so the legend is its translation.
		await expect(canvas.getByRole('group', { name: t('settings.language.legend') })).toBeVisible();
	},
});

export const OneLanguage = meta.story({
	decorators: [
		applicationConfig({ providers: [{ provide: OFFERED_LOCALES_TOKEN, useValue: ['de'] }] }),
	],
	async play({ canvas }) {
		await expect(canvas.queryByRole('radio')).toBeNull();
		await expect(canvas.queryByRole('group')).toBeNull();
	},
});

export const LanguageInUseNotOffered = meta.story({
	args: { value: 'en' },
	decorators: [
		applicationConfig({ providers: [{ provide: OFFERED_LOCALES_TOKEN, useValue: ['de'] }] }),
	],
	async play({ canvas }) {
		// A person who has English stored sees it, so the choice does not hide the language in use.
		await expect(canvas.getByRole('radio', { name: 'English' })).toBeChecked();
		await expect(canvas.getByRole('radio', { name: 'Deutsch' })).not.toBeChecked();
	},
});
