// Runs every story as a test in headless Chromium (Vitest browser mode), in three projects: light
// and dark in German, and light in English. Each story's `play` function and its axe check run in
// every project. Contrast does not depend on the language, layout does, so English runs in light only.
import { fileURLToPath } from 'node:url';

import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { defineConfig } from 'vite-plus';
import { playwright } from 'vite-plus/test/browser-playwright';

const configDir = fileURLToPath(new URL('.storybook', import.meta.url));

/**
 * One Vitest project that runs all stories in the given theme and language.
 *
 * @param theme - The theme `.storybook/preview.ts` sets when the toolbar has picked none.
 * @param locale - The language it sets when the toolbar has picked none.
 * @returns The project config.
 */
function storiesProject(theme: 'dark' | 'light', locale: 'de' | 'en') {
	return {
		define: { __WG_LOCALE__: JSON.stringify(locale), __WG_THEME__: JSON.stringify(theme) },
		plugins: [storybookTest({ configDir })],
		test: {
			browser: {
				enabled: true,
				headless: true,
				instances: [{ browser: 'chromium' as const }],
				provider: playwright(),
			},
			name: `stories-${theme}-${locale}`,
		},
	};
}

export default defineConfig({
	test: {
		// Only with `--coverage` (CI passes it; SonarQube Cloud reads the lcov file). The projects run the
		// same stories, so the one report covers the app code they render; the stories themselves and the
		// test doubles are test code.
		coverage: {
			exclude: ['**/*.stories.ts', '**/*.spec.ts', '**/testing/**'],
			include: ['src/**/*.ts'],
			provider: 'v8',
			reporter: ['lcov'],
			reportsDirectory: 'coverage/stories',
		},
		projects: [
			storiesProject('light', 'de'),
			storiesProject('dark', 'de'),
			storiesProject('light', 'en'),
		],
	},
});
