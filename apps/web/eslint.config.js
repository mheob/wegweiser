// ESLint lints only the Angular templates; oxlint (`vp check`) covers every TypeScript file.
import angular from 'angular-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig([
	// Build and test output: ESLint would read its JavaScript files and report their directives.
	globalIgnores(['.angular/', 'coverage/', 'dist/', 'storybook-static/']),
	{
		extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
		files: ['src/**/*.html'],
	},
]);
