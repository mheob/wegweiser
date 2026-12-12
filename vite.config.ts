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
		rules: { 'vite-plus/prefer-vite-plus-imports': 'error' },
	},
	staged: {
		'*': 'vp check --fix',
		'**/package.json': 'pnpm check:catalog',
	},
	test: {
		projects: [{ test: { include: ['scripts/**/*.test.ts'], name: 'scripts' } }, 'packages/shared'],
	},
});
