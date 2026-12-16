import { defineMain } from '@storybook/angular-vite/node';
import { defaultClientConditions, mergeConfig } from 'vite-plus';

export default defineMain({
	addons: ['@storybook/addon-vitest', '@storybook/addon-a11y'],
	// Storybook sends usage data to its own servers unless told not to.
	core: { disableTelemetry: true },
	framework: {
		name: '@storybook/angular-vite',
		options: {
			// The root `vite.config.ts` configures Vite+ (format, lint, tests), not the Storybook build.
			builder: { viteConfigPath: null },
			// No generated API docs: Compodoc is not installed.
			compodoc: false,
		},
	},
	// The icon sprite and the logos, served next to the stories like the app serves them.
	staticDirs: ['../public'],
	stories: ['../src/**/*.stories.ts'],
	// `@wegweiser/shared` and its `#/…` imports resolve to the package's source, as in the app build
	// (`conditions` in `angular.json`).
	viteFinal: (config) =>
		mergeConfig(config, {
			resolve: { conditions: ['@wegweiser/source', ...defaultClientConditions] },
		}),
});
