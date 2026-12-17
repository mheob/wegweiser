import { API_PATHS } from '@wegweiser/shared';

import { expect, test } from '#support/fixtures';
import { SIGNED_OUT } from '#support/stack';

// A well-formed invitation token (43 characters), invented. The API refuses it; the test never clicks.
const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789_-ABCDE';

// The axe checks of both pages are in `a11y.spec.ts`.
test.describe('sign-in and invitation page, signed out', () => {
	test.use({ storageState: SIGNED_OUT });

	test('the sign-in page does not request the WEG identity', async ({ page }) => {
		const paths: string[] = [];
		page.on('request', (request) => {
			paths.push(new URL(request.url()).pathname);
		});

		await page.goto('/anmelden');

		await expect(page.getByRole('heading', { level: 1, name: 'Anmelden' })).toBeVisible();

		await page.waitForLoadState('networkidle');

		expect(paths).not.toContain(API_PATHS.identity);
	});

	// Mail scanners and link previews open links: opening one must use nothing up and tell the server
	// nothing, so the page sends no API request at all before the click.
	test('the invitation page sends no api request on load', async ({ page }) => {
		const apiPaths: string[] = [];
		page.on('request', (request) => {
			const { pathname } = new URL(request.url());
			if (pathname.startsWith('/api/')) apiPaths.push(pathname);
		});

		await page.goto(`/einladung#${TOKEN}`);

		await expect(page.getByRole('button', { name: 'Einladung annehmen' })).toBeVisible();
		// The page removes the fragment, so the token is in no later request or history entry.
		expect(new URL(page.url()).hash).toBe('');

		// Give a request that a scanner-triggering page might still send time to leave.
		await page.waitForLoadState('networkidle');

		expect(apiPaths).toStrictEqual([]);
	});
});
