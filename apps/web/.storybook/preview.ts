// oxlint-disable-next-line no-restricted-imports -- CSS, which the `#/…` alias does not map
import '../src/styles.css';
import { inject, provideAppInitializer } from '@angular/core';
import addonA11y from '@storybook/addon-a11y';
import { applicationConfig, definePreview } from '@storybook/angular-vite';
import { DEFAULT_LOCALE, getTranslator, isLocale, type Locale } from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { setStoryLanguage, storyLanguage } from '#storybook/translate';

// Not global on purpose: `storybook dev` and `storybook build` do not define these two, so a story
// that reads one breaks there. Stories ask `storyLanguage()` of `#storybook/translate`.
/**
 * The theme of the Vitest project that runs the stories (`vitest.storybook.config.ts`).
 */
declare const __WG_THEME__: 'dark' | 'light';
/**
 * The language of the Vitest project that runs the stories (`vitest.storybook.config.ts`).
 */
declare const __WG_LOCALE__: Locale;

/**
 * The theme a story renders in.
 *
 * @param picked - The `theme` global, set when the toolbar has picked a theme.
 * @returns The picked theme, else the theme of the Vitest project, else light.
 */
function storyTheme(picked: unknown): 'dark' | 'light' {
	if (picked === 'dark' || picked === 'light') return picked;
	// oxlint-disable-next-line unicorn/no-typeof-undefined -- an undeclared name: only `typeof` does not throw
	return typeof __WG_THEME__ === 'undefined' ? 'light' : __WG_THEME__;
}

/**
 * The language a story renders in.
 *
 * @param picked - The `locale` global, set when the toolbar has picked a language.
 * @returns The picked language, else the language of the Vitest project, else German in the
 *   Storybook UI. A Vitest run without the project's language throws: it would silently run the
 *   English project in German, and every `t()` assertion would still agree with the page.
 */
function pickedLocale(picked: unknown): Locale {
	if (isLocale(picked)) return picked;
	// oxlint-disable-next-line unicorn/no-typeof-undefined -- an undeclared name: only `typeof` does not throw
	if (typeof __WG_LOCALE__ !== 'undefined') return __WG_LOCALE__;
	if (import.meta.env.MODE === 'test') {
		throw new Error('__WG_LOCALE__ is not defined: check `define` in vitest.storybook.config.ts');
	}
	return DEFAULT_LOCALE;
}

export default definePreview({
	addons: [addonA11y()],
	decorators: [
		// The app of a story starts in the language of the story, whatever storage the story provides.
		applicationConfig({
			providers: [provideAppInitializer(async () => inject(I18n).use(storyLanguage()))],
		}),
		(story, context) => {
			document.documentElement.dataset['theme'] = storyTheme(context.globals['theme']);
			return story();
		},
	],
	// No default value for `theme` and `locale`: with one, the Vitest project's would never apply.
	globalTypes: {
		locale: {
			description: 'Language',
			toolbar: { dynamicTitle: true, icon: 'globe', items: ['de', 'en'], title: 'Language' },
		},
		theme: {
			description: 'Color theme',
			toolbar: { dynamicTitle: true, icon: 'contrast', items: ['light', 'dark'], title: 'Theme' },
		},
	},
	loaders: [
		async ({ globals }) => {
			const locale = pickedLocale(globals['locale']);
			// Fills the cache, so `I18n` finds the translator synchronously when a story builds it.
			const translator = await getTranslator(locale);
			// A fresh storage for every story: the language, and nothing a story before it left behind.
			localStorage.setItem('wg.settings', JSON.stringify({ language: locale }));
			setStoryLanguage(locale, translator);
		},
	],
	parameters: {
		// Every story runs axe; a violation fails its test.
		a11y: { test: 'error' },
	},
});
