import { baseConfig as fmtBaseConfig } from '@mheob/oxfmt-config';
import { baseConfig, baseJsConfig } from '@mheob/oxlint-config';
import { defineConfig } from 'vite-plus';

export default defineConfig({
	fmt: {
		...fmtBaseConfig,
		// Component templates use Angular syntax (`@if`, `@for`, bindings); as plain HTML, oxfmt wraps
		// control-flow blocks like text. Same as the `parser: angular` override `ng new` writes for Prettier.
		associations: [{ files: ['apps/web/src/app/**/*.html'], language: 'angular-html' }],
		// Plans and specs keep their code samples as written, `vp fmt` would rewrite them. Changesets
		// writes the changelog; build output and the Angular cache are generated. `tokens.css` and
		// `bundle.css` are copies of the design system (`node tools/src/sync-design.ts`) and stay
		// byte-identical to it.
		ignorePatterns: [
			'**/CHANGELOG.md',
			'docs/superpowers/**',
			'**/dist/**',
			'**/.angular/**',
			'apps/web/src/design/tokens.css',
			'apps/web/src/design/bundle.css',
		],
	},
	lint: {
		extends: [baseConfig, baseJsConfig],
		ignorePatterns: ['**/dist/**', '**/.angular/**'],
		jsPlugins: [
			{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' },
			{ name: 'angular', specifier: '@angular-eslint/eslint-plugin' },
		],
		options: { typeAware: true, typeCheck: true },
		overrides: [
			{
				// angular-eslint's TypeScript rules (ts-recommended plus `prefer-signals`) through oxlint's JS
				// plugins. Rules that need type information (`no-uncalled-signals`, `prefer-signal-model`,
				// `reactive-context-must-read-signal`, `no-developer-preview`, `no-experimental`) crash there.
				// Templates (`*.html`) are linted by ESLint in `apps/web`.
				files: ['apps/web/src/**/*.ts'],
				rules: {
					'angular/contextual-lifecycle': 'error',
					'angular/no-empty-lifecycle-method': 'error',
					'angular/no-input-rename': 'error',
					'angular/no-inputs-metadata-property': 'error',
					'angular/no-output-native': 'error',
					'angular/no-output-on-prefix': 'error',
					'angular/no-output-rename': 'error',
					'angular/no-outputs-metadata-property': 'error',
					'angular/prefer-inject': 'error',
					'angular/prefer-on-push-component-change-detection': 'error',
					'angular/prefer-signals': 'error',
					'angular/prefer-standalone': 'error',
					'angular/use-lifecycle-interface': 'warn',
					'angular/use-pipe-transform-interface': 'error',
				},
			},
			{
				// `ng generate` writes `*.spec.ts`, and the Angular unit-test builder runs them.
				files: ['apps/web/src/**/*.ts'],
				plugins: ['vitest'],
				rules: {
					'vitest/consistent-test-filename': ['warn', { pattern: String.raw`.*\.spec\.ts$` }],
				},
			},
			{
				// Decorators and play functions get Storybook's context object, `viteFinal` gets Vite's config,
				// and stories read DOM elements; none of these types is readonly.
				files: [
					'apps/web/.storybook/main.ts',
					'apps/web/.storybook/preview.ts',
					'apps/web/src/**/*.stories.ts',
				],
				rules: { 'typescript/prefer-readonly-parameter-types': 'off' },
			},
			{
				// The Storybook preview loads the global styles by import, and `__WG_THEME__` and `__WG_LOCALE__` are
				// the theme and the language the Vitest project defines (`apps/web/vitest.storybook.config.ts`).
				files: ['apps/web/.storybook/preview.ts'],
				rules: {
					'import/no-unassigned-import': ['error', { allow: ['**/*.css'] }],
					'no-underscore-dangle': ['error', { allow: ['__WG_LOCALE__', '__WG_THEME__'] }],
				},
			},
			{
				// The probe story compares with the language the Vitest project defines, not with `t()`.
				files: ['apps/web/src/app/i18n/language-fieldset.stories.ts'],
				rules: { 'no-underscore-dangle': ['error', { allow: ['__WG_LOCALE__'] }] },
			},
			{
				// The entry files of both apps and the migration script are ES modules that nothing
				// `require()`s.
				files: ['apps/*/src/main.ts', 'apps/api/src/db/migrate.ts'],
				rules: { 'node/no-top-level-await': 'off' },
			},
			{
				// Nest resolves constructor dependencies from `design:paramtypes` (`emitDecoratorMetadata`). An
				// `import type` erases the class, and `vp check --fix` (staged hook) would break dependency
				// injection without a type error: oxlint's rule does not know about decorator metadata.
				files: ['apps/api/src/**/*.ts'],
				rules: {
					'typescript/consistent-type-imports': 'off',
					// Injected services, the database handle (`Db`) and framework objects (the app, the
					// arguments host, the Express request and response) are classes, not readonly data.
					'typescript/prefer-readonly-parameter-types': [
						'warn',
						{
							allow: [
								'Db',
								{ from: 'lib', name: 'AbortSignal' },
								{ from: 'package', name: 'Request', package: 'express' },
								{ from: 'package', name: 'Response', package: 'express' },
							],
							checkParameterProperties: false,
							treatMethodsAsReadonly: true,
						},
					],
				},
			},
			{
				// The API's test helpers take the app under test (`TestApp`) and its database, both classes,
				// as the code in `apps/api/src` takes `Db`.
				files: ['apps/api/test/**/*.ts'],
				rules: {
					'typescript/prefer-readonly-parameter-types': [
						'warn',
						{ allow: ['Db', 'TestApp', { from: 'lib', name: 'AbortSignal' }] },
					],
				},
			},
			{
				// Drizzle tables: the order of the columns is the order in the migration and keeps the
				// library's model readable, and the extra-config callback gets Drizzle's mutable column map.
				files: ['apps/api/src/db/*-tables.ts'],
				rules: { 'eslint/sort-keys': 'off', 'typescript/prefer-readonly-parameter-types': 'off' },
			},
			{
				// Playwright is not Vitest: its specs and config are named `*.spec.ts`, read `process.env` for the
				// target (`BASE_URL`), run `page.evaluate` callbacks in the browser, take Playwright's mutable
				// objects (`page`, `request`) and check several pages in turn.
				files: ['e2e/**/*.ts'],
				plugins: ['vitest'],
				rules: {
					'eslint/no-await-in-loop': 'off',
					'eslint/no-underscore-dangle': ['error', { allow: ['__themeAtDcl'] }],
					'node/no-process-env': 'off',
					'typescript/prefer-readonly-parameter-types': 'off',
					// The `page.evaluate` callbacks run in the browser, where `window` is the page's global.
					'unicorn/prefer-global-this': 'off',
					'vitest/consistent-test-filename': 'off',
				},
			},
			{
				// The two CLI entry points run directly with Node (`node tools/src/sync-design.ts`): they print
				// their result, use top-level await behind `import.meta.main` and end with that block.
				files: ['tools/src/*.ts'],
				rules: {
					'import/exports-last': 'off',
					'no-console': 'off',
					'node/no-top-level-await': 'off',
				},
			},
		],
		rules: {
			// Imports inside a package go through its alias (`imports` in its package.json, `#/…`), without
			// a file extension (docs/agents/tooling.md).
			'no-restricted-imports': [
				'error',
				{
					patterns: [
						{ message: 'Use the package alias (#/…).', regex: String.raw`^\.{1,2}(?:/|$)` },
						{ message: 'Leave out the file extension.', regex: String.raw`^[.#].*\.[cm]?[jt]sx?$` },
					],
				},
			],
			'vite-plus/prefer-vite-plus-imports': 'error',
		},
	},
	staged: {
		'*': 'vp check --fix',
		'**/package.json': 'pnpm check:catalog',
		// oxlint cannot read Angular templates; ESLint with angular-eslint lints them (`apps/web`).
		'apps/web/src/**/*.html': 'pnpm --filter @wegweiser/web exec eslint',
		// The design token rule (no hex, no px, no named colors) for the app's own CSS. The copies in
		// `apps/web/src/design/` and `app-tokens.css` are not matched.
		'apps/web/src/app/**/*.css':
			'pnpm --filter @wegweiser/tools exec stylelint --config stylelint.config.mjs',
	},
	test: {
		// `vp test run --coverage` (CI job `test`) writes `coverage/lcov.info` for SonarQube Cloud.
		coverage: { reporter: ['text', 'lcov'] },
		// `apps/web` is left out: the Angular CLI runs its tests (`ng test`), they need the Angular compiler.
		projects: [
			{ test: { include: ['scripts/**/*.test.ts'], name: 'scripts' } },
			'packages/shared',
			'apps/api',
			'tools',
		],
	},
});
