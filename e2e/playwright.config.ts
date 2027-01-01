import { defineConfig, devices } from '@playwright/test';

import { ADMIN_STATE } from '#support/stack';

const remoteBaseURL = process.env.BASE_URL;
const isCi = Boolean(process.env.CI);
/** Against the local Docker stack, not a deployed app. */
const isLocal = remoteBaseURL === undefined;
/**
 * The help screenshots (`e2e/scripts/screenshots.sh`): the project `screenshots` exists only then, and
 * the browser of its shots runs in the pinned Playwright container, so the pixels are the same on
 * every machine. The signed-in state still comes from the `setup` project on this machine.
 */
const screenshotsBrowser = process.env.SCREENSHOTS_WS;

const desktop = { ...devices['Desktop Chrome'], viewport: { height: 800, width: 1280 } };
const phone = {
	...devices['Desktop Chrome'],
	hasTouch: true,
	isMobile: true,
	viewport: { height: 812, width: 375 },
};

// Locally, the project `setup` invites the first admin with the operator's command, sets up a passkey
// and saves the admin's signed-in state; the other projects start every test with it. Against a
// deployed app (`BASE_URL`) there is no setup and no state: only `@smoke` tests run there, and they
// read without signing in. A test with another person creates that person's context itself.
const signedIn = isLocal ? { dependencies: ['setup'], storageState: ADMIN_STATE } : {};

// The race of two admins who deactivate each other needs exactly two active admins, so it changes the
// admin's roles for a moment. It runs after the other projects, when no other test needs them.
const LAST_ADMIN_SPEC = /last-admin\.spec\.ts/u;
// What all tests left in the database: it runs at the very end.
const NAMES_SPEC = /unique-names\.spec\.ts/u;
const LATE_SPECS = [LAST_ADMIN_SPEC, NAMES_SPEC];

// Tests tagged `@smoke` are safe against production: read-only, no settings left behind.
export default defineConfig({
	forbidOnly: isCi,
	globalSetup: './support/global-setup.ts',
	projects: [
		...(isLocal
			? [
					{
						name: 'setup',
						// A second attempt would find the admin of the first one and refuse.
						retries: 0,
						testMatch: /auth\.setup\.ts/u,
						// No trace: it would hold the first admin's invitation link. Its `error-context.md`
						// holds none: the helpers keep links out of error messages, and no page shows it.
						use: { ...desktop, trace: 'off' as const },
					},
				]
			: []),
		{
			dependencies: signedIn.dependencies,
			name: 'desktop',
			testIgnore: LATE_SPECS,
			use: { ...desktop, storageState: signedIn.storageState },
		},
		{
			dependencies: signedIn.dependencies,
			name: 'phone',
			testIgnore: LATE_SPECS,
			use: { ...phone, storageState: signedIn.storageState },
		},
		...(isLocal && screenshotsBrowser !== undefined
			? [
					{
						dependencies: ['setup'],
						name: 'screenshots',
						// A shot is a pixel comparison, never a retry: a flaky page has to be fixed.
						retries: 0,
						snapshotPathTemplate: '../apps/web/public/help/{arg}{ext}',
						testDir: './screenshots',
						use: {
							...desktop,
							colorScheme: 'light' as const,
							connectOptions: { exposeNetwork: '<loopback>', wsEndpoint: screenshotsBrowser },
							storageState: ADMIN_STATE,
							// The artifacts would hold nothing secret here, but a pass needs none.
							trace: 'off' as const,
						},
					},
				]
			: []),
		...(isLocal && screenshotsBrowser === undefined
			? [
					{
						dependencies: ['desktop', 'phone'],
						name: 'last-admin',
						testMatch: LAST_ADMIN_SPEC,
						use: { ...desktop, storageState: ADMIN_STATE },
					},
					{
						dependencies: ['last-admin'],
						name: 'unique-names',
						testMatch: NAMES_SPEC,
						use: { ...desktop, storageState: ADMIN_STATE },
					},
				]
			: []),
	],
	reporter: isCi ? [['list'], ['html', { open: 'never' }]] : 'list',
	retries: isCi ? 1 : 0,
	testDir: './tests',
	use: {
		baseURL: remoteBaseURL ?? 'http://localhost:8080',
		locale: 'de-DE',
		// The artifacts of a failed test (trace, `error-context.md`, screenshots; CI uploads them) hold
		// invitation links, authenticator secrets and cookies, all of the throwaway Compose stack. So the
		// full suite never runs against a real deployment: there only `@smoke` runs, signed out.
		trace: 'retain-on-failure',
	},
	// Against a deployed app (`BASE_URL`) nothing is started. Otherwise Playwright runs the Docker
	// Compose stack in the foreground and stops it on exit.
	webServer:
		remoteBaseURL === undefined
			? {
					command: 'docker compose up --build',
					cwd: '..',
					gracefulShutdown: { signal: 'SIGTERM', timeout: 15_000 },
					reuseExistingServer: !isCi,
					timeout: 300_000,
					url: 'http://localhost:8080/api/health',
				}
			: undefined,
});
