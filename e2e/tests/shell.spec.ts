import { expect, test } from '#support/fixtures';
import { SIGNED_OUT } from '#support/stack';

// Signed in as the admin of the setup project, except where a test says otherwise.

test('shows the shell with wordmark and title', async ({ page }) => {
	await page.goto('/');

	await expect(page).toHaveTitle('Übersicht – WEGweiser');
	// The side navigation (with its wordmark) is hidden on a phone; the page content has one too.
	await expect(page.locator('.wg-wordmark:visible').first()).toBeVisible();
	await expect(page.locator('html[lang="de"]')).toHaveCount(1);
});

test.describe('signed out', () => {
	test.use({ storageState: SIGNED_OUT });

	// The server answers a deep link with the app, not with JSON: the app's sign-in page shows.
	test('reload on a deep link returns the app @smoke', async ({ page }) => {
		await page.goto('/einstellungen');
		const response = await page.reload();

		expect(response?.headers()['content-type']).toContain('text/html');

		await expect(page).toHaveURL(/\/anmelden\?ziel=%2Feinstellungen$/u);
		await expect(page.getByRole('heading', { level: 1, name: 'Anmelden' })).toBeVisible();
	});
});

test('unknown page shows not found', async ({ page }) => {
	await page.goto('/gibt-es-nicht');

	await expect(page.getByRole('heading', { name: 'Seite nicht gefunden' })).toBeVisible();
});

test('skip link is the first tab stop and focus is visible', async ({ page }) => {
	await page.goto('/');

	// The shell renders once the app knows the session: a Tab before that finds no tab stop.
	await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();

	await page.keyboard.press('Tab');
	const focused = page.locator(':focus');

	await expect(focused).toHaveText('Zum Inhalt springen');

	const outlineStyle = await focused.evaluate((element) => getComputedStyle(element).outlineStyle);

	expect(outlineStyle).not.toBe('none');
});

test('skip link keeps the page and moves focus to the content', async ({ page }) => {
	await page.goto('/einstellungen');

	await expect(page.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeVisible();

	await page.keyboard.press('Tab');
	await page.keyboard.press('Enter');

	await expect(page).toHaveURL(/\/einstellungen$/u);
	await expect(page.locator('main#main')).toBeFocused();

	const outlineStyle = await page
		.locator('main#main')
		.evaluate((element) => getComputedStyle(element).outlineStyle);

	expect(outlineStyle).not.toBe('none');
});
