import { defaultServerConditions, defineConfig } from 'vite-plus';

const conditions = ['@wegweiser/source', ...defaultServerConditions];

export default defineConfig({
	// Vitest loads the global setup in its own environment, `__vitest__`, which does not read
	// `ssr.resolve.conditions`; without this the setup's `#/…` imports resolve to `dist`, which only
	// exists after a build.
	environments: { __vitest__: { resolve: { conditions } } },
	// The tests run in Node (Vite's server environment) and read the sources of `@wegweiser/shared`
	// and of this package (`#/…`) through the `@wegweiser/source` condition.
	ssr: { resolve: { conditions } },
	test: {
		// One migrated database for the whole run; `createTestDb` copies it.
		globalSetup: ['test/support/global-setup.ts'],
		include: ['test/**/*.test.ts'],
		// Each test boots the app on PGlite and Better Auth, which takes seconds on a busy machine or
		// a 4-vCPU CI runner. A guard against those spikes, not a fix for slow tests.
		testTimeout: 15_000,
	},
});
