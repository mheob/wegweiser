import { expect, test } from '#support/fixtures';

// Signed in as the admin of the setup project.

declare global {
	interface Window {
		/** The theme the page had when `DOMContentLoaded` fired, recorded by the test. */
		__themeAtDcl?: string;
	}
}

test('theme choice survives a reload', async ({ page }) => {
	await page.goto('/einstellungen');
	await page.getByRole('radio', { name: 'Dunkel' }).check();

	await expect(page.locator('html[data-theme="dark"]')).toHaveCount(1);

	await page.reload();

	await expect(page.locator('html[data-theme="dark"]')).toHaveCount(1);
});

// Limit: deferred module scripts run before `DOMContentLoaded`, so the sampled theme alone would also
// pass if Angular set it before that event. The second assertion therefore checks that the served HTML
// loads the boot script as a blocking classic script (no module, no defer, no async) and that the
// file serves the logic that reads `wg.settings`.
test('dark system preference applies before first paint', async ({ browser, baseURL }) => {
	const context = await browser.newContext({ baseURL, colorScheme: 'dark', locale: 'de-DE' });
	const page = await context.newPage();
	await page.addInitScript(() => {
		document.addEventListener('DOMContentLoaded', () => {
			window.__themeAtDcl = document.documentElement.dataset.theme;
		});
	});
	await page.goto('/');
	const themeAtDcl = await page.evaluate(() => window.__themeAtDcl);

	expect(themeAtDcl).toBe('dark');

	const response = await context.request.get('/');
	const html = await response.text();

	expect(html).toMatch(/<head>[\s\S]*<script src="boot-theme\.js"><\/script>[\s\S]*<\/head>/u);
	expect(html).not.toMatch(/<script>/u);

	const boot = await context.request.get('/boot-theme.js');

	expect(boot.status()).toBe(200);
	expect(await boot.text()).toContain('wg.settings');

	await context.close();
});

test('large text has no horizontal scroll on a phone', async ({ page }, testInfo) => {
	test.skip(testInfo.project.name !== 'phone', 'phone only');

	await page.goto('/einstellungen');
	await page.getByRole('radio', { name: 'Groß' }).check();

	await expect(page.locator('html[data-textsize="large"]')).toHaveCount(1);

	const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

	expect(fits).toBe(true);
});
