// oxlint-disable-next-line no-restricted-imports -- CSS, which the `#/…` alias does not map
import '../src/styles.css';
import addonA11y from '@storybook/addon-a11y';
import { definePreview } from '@storybook/angular-vite';

declare global {
	/**
	 * The theme of the Vitest project that runs the stories (`vitest.storybook.config.ts`). Not
	 * defined in `storybook dev` and `storybook build`.
	 */
	const __WG_THEME__: 'dark' | 'light';
}

/**
 * The theme a story renders in.
 *
 * @param picked - The `theme` global, set when the toolbar has picked a theme.
 * @returns The picked theme, else the theme of the Vitest project, else light.
 */
function storyTheme(picked: unknown): 'dark' | 'light' {
	if (picked === 'dark' || picked === 'light') return picked;
	return typeof __WG_THEME__ === 'undefined' ? 'light' : __WG_THEME__;
}

export default definePreview({
	addons: [addonA11y()],
	decorators: [
		(story, context) => {
			document.documentElement.dataset['theme'] = storyTheme(context.globals['theme']);
			return story();
		},
	],
	// No default value for `theme`: with one, the theme of the Vitest project would never apply.
	globalTypes: {
		theme: {
			description: 'Color theme',
			toolbar: { dynamicTitle: true, icon: 'contrast', items: ['light', 'dark'], title: 'Theme' },
		},
	},
	parameters: {
		// Every story runs axe; a violation fails its test.
		a11y: { test: 'error' },
	},
});
