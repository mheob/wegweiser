// ESLint lints only the Angular templates; oxlint (`vp check`) covers every TypeScript file.
import angular from 'angular-eslint';
import { defineConfig } from 'eslint/config';

export default defineConfig({
	extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
	files: ['src/**/*.html'],
});
