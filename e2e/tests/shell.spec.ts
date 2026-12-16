import { expect, test } from '@playwright/test';

test('shows the shell with wordmark and title @smoke', async ({ page }) => {
	await page.goto('/');

	await expect(page).toHaveTitle('Übersicht – WEGweiser');
	// The side navigation (with its wordmark) is hidden on a phone; the page content has one too.
	await expect(page.locator('.wg-wordmark:visible').first()).toBeVisible();
	await expect(page.locator('html[lang="de"]')).toHaveCount(1);
});

test('reload on a deep link returns the app @smoke', async ({ page }) => {
	await page.goto('/einstellungen');
	await page.reload();

	await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
});

test('unknown page shows not found', async ({ page }) => {
	await page.goto('/gibt-es-nicht');

	await expect(page.getByRole('heading', { name: 'Seite nicht gefunden' })).toBeVisible();
});

test('skip link is the first tab stop and focus is visible', async ({ page }) => {
	await page.goto('/');
	await page.keyboard.press('Tab');
	const focused = page.locator(':focus');

	await expect(focused).toHaveText('Zum Inhalt springen');

	const outlineStyle = await focused.evaluate((element) => getComputedStyle(element).outlineStyle);

	expect(outlineStyle).not.toBe('none');
});

test('skip link keeps the page and moves focus to the content', async ({ page }) => {
	await page.goto('/einstellungen');
	await page.keyboard.press('Tab');
	await page.keyboard.press('Enter');

	await expect(page).toHaveURL(/\/einstellungen$/u);
	await expect(page.locator('main#main')).toBeFocused();

	const outlineStyle = await page
		.locator('main#main')
		.evaluate((element) => getComputedStyle(element).outlineStyle);

	expect(outlineStyle).not.toBe('none');
});
