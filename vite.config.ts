import { baseConfig as fmtBaseConfig } from '@mheob/oxfmt-config';
import { baseConfig, baseJsConfig } from '@mheob/oxlint-config';
import { defineConfig } from 'vite-plus';

export default defineConfig({
	fmt: {
		...fmtBaseConfig,
		// Plans and specs keep their code samples as written, `vp fmt` would rewrite them. Changesets
		// writes the changelog; build output and the Angular cache are generated.
		ignorePatterns: ['**/CHANGELOG.md', 'docs/superpowers/**', '**/dist/**', '**/.angular/**'],
	},
	lint: {
		extends: [baseConfig, baseJsConfig],
		ignorePatterns: ['**/dist/**', '**/.angular/**'],
		jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
		options: { typeAware: true, typeCheck: true },
		overrides: [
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
					// arguments host, the Express response) are classes, not readonly data.
					'typescript/prefer-readonly-parameter-types': [
						'warn',
						{
							allow: ['Db', { from: 'package', name: 'Response', package: 'express' }],
							checkParameterProperties: false,
							treatMethodsAsReadonly: true,
						},
					],
				},
			},
		],
		rules: { 'vite-plus/prefer-vite-plus-imports': 'error' },
	},
	staged: {
		'*': 'vp check --fix',
		'**/package.json': 'pnpm check:catalog',
	},
	test: {
		projects: [
			{ test: { include: ['scripts/**/*.test.ts'], name: 'scripts' } },
			'packages/shared',
			'apps/api',
		],
	},
});
