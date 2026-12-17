import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// A well-formed invitation token (43 characters), invented. The API refuses it; the test never clicks.
const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789_-ABCDE';
const IDENTITY_PATH = '/api/identity';
const ACCEPT_PATH = '/api/auth/invitation/accept';
const schemes = ['light', 'dark'] as const;

test.describe('sign-in and invitation page, signed out', () => {
	test('neither page requests the WEG identity, and the invitation page sends nothing on load', async ({
		page,
	}) => {
		const paths: string[] = [];
		page.on('request', (request) => {
			paths.push(new URL(request.url()).pathname);
		});

		await page.goto('/anmelden');

		await expect(page.getByRole('heading', { level: 1, name: 'Anmelden' })).toBeVisible();

		await page.goto(`/einladung#${TOKEN}`);

		await expect(page.getByRole('button', { name: 'Einladung annehmen' })).toBeVisible();
		// The page removes the fragment, so the token is in no later request or history entry.
		expect(new URL(page.url()).hash).toBe('');

		// Give a request that a scanner-triggering page might still send time to leave.
		await page.waitForLoadState('networkidle');

		expect(paths).not.toContain(IDENTITY_PATH);
		expect(paths).not.toContain(ACCEPT_PATH);
	});

	test('no axe violations on both pages in light and dark', async ({ page }) => {
		const targets = [
			{ heading: 'Anmelden', url: '/anmelden' },
			{ heading: 'Willkommen bei WEGweiser', url: `/einladung#${TOKEN}` },
		];
		for (const colorScheme of schemes) {
			await page.emulateMedia({ colorScheme });
			for (const { heading, url } of targets) {
				await page.goto(url);

				await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);
				await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();

				const { violations } = await new AxeBuilder({ page })
					.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
					.analyze();

				expect(violations, `${url} (${colorScheme})`).toEqual([]);
			}
		}
	});
});
