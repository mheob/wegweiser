import { defineConfig, devices } from '@playwright/test';

const remoteBaseURL = process.env.BASE_URL;
const isCi = Boolean(process.env.CI);

// Tests tagged `@smoke` are safe against production: read-only, no settings left behind.
export default defineConfig({
	forbidOnly: isCi,
	projects: [
		{
			name: 'desktop',
			use: { ...devices['Desktop Chrome'], viewport: { height: 800, width: 1280 } },
		},
		{
			name: 'phone',
			use: {
				...devices['Desktop Chrome'],
				hasTouch: true,
				isMobile: true,
				viewport: { height: 812, width: 375 },
			},
		},
	],
	reporter: isCi ? [['list'], ['html', { open: 'never' }]] : 'list',
	retries: isCi ? 1 : 0,
	testDir: './tests',
	use: {
		baseURL: remoteBaseURL ?? 'http://localhost:8080',
		locale: 'de-DE',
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
