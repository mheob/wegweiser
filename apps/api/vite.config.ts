import { defaultServerConditions, defineConfig } from 'vite-plus';

export default defineConfig({
	ssr: {
		// The tests run in Node (Vite's server environment) and read `@wegweiser/shared` from its source.
		resolve: { conditions: ['@wegweiser/source', ...defaultServerConditions] },
	},
	test: {
		include: ['test/**/*.test.ts'],
	},
});
