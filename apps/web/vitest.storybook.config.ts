// Runs every story as a test in headless Chromium (Vitest browser mode), once per theme: each
// story's `play` function and its axe check run in light and in dark.
import { fileURLToPath } from 'node:url';

import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { defineConfig } from 'vite-plus';
import { playwright } from 'vite-plus/test/browser-playwright';

const configDir = fileURLToPath(new URL('.storybook', import.meta.url));

/**
 * One Vitest project that runs all stories in the given theme.
 *
 * @param theme - The theme `.storybook/preview.ts` sets when the toolbar has picked none.
 * @returns The project config.
 */
function storiesProject(theme: 'dark' | 'light') {
	return {
		define: { __WG_THEME__: JSON.stringify(theme) },
		plugins: [storybookTest({ configDir })],
		test: {
			browser: {
				enabled: true,
				headless: true,
				instances: [{ browser: 'chromium' as const }],
				provider: playwright(),
			},
			name: `stories-${theme}`,
		},
	};
}

export default defineConfig({
	test: { projects: [storiesProject('light'), storiesProject('dark')] },
});
