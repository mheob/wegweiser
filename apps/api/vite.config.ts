import { defaultServerConditions, defineConfig } from 'vite-plus';

export default defineConfig({
	ssr: {
		// The tests run in Node (Vite's server environment) and read `@wegweiser/shared` from its source.
		resolve: { conditions: ['@wegweiser/source', ...defaultServerConditions] },
	},
	test: {
		// One migrated database for the whole run; `createTestDb` copies it.
		globalSetup: ['test/support/global-setup.ts'],
		include: ['test/**/*.test.ts'],
		// Each test boots the app on PGlite and Better Auth, which takes seconds on a busy machine or
		// a 4-vCPU CI runner. A guard against those spikes, not a fix for slow tests.
		testTimeout: 15_000,
	},
});
