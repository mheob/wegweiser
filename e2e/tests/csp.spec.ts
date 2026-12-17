import { expect, test, type Page } from '@playwright/test';

declare global {
	interface Window {
		/** The `securitypolicyviolation` events of the page, collected by the init script. */
		cspViolations?: string[];
	}
}

// A well-formed invitation token (43 characters), invented. The page sends nothing before a click.
const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789_-ABCDE';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		window.cspViolations = [];
		document.addEventListener('securitypolicyviolation', (event) => {
			window.cspViolations?.push(`${event.violatedDirective}: ${event.blockedURI}`);
		});
	});
});

async function violations(page: Page): Promise<string[]> {
	await page.waitForLoadState('networkidle');
	return page.evaluate(() => window.cspViolations ?? []);
}

test.describe('content security policy, signed out', () => {
	test('no violations on the sign-in page @smoke', async ({ page }) => {
		await page.goto('/anmelden');

		await expect(page.getByRole('heading', { level: 1, name: 'Anmelden' })).toBeVisible();
		expect(await violations(page)).toStrictEqual([]);
	});

	test('no violations on the invitation page', async ({ page }) => {
		await page.goto(`/einladung#${TOKEN}`);

		await expect(page.getByRole('button', { name: 'Einladung annehmen' })).toBeVisible();
		expect(await violations(page)).toStrictEqual([]);
	});
});

// Needs the admin's signed-in state, which Task 12 adds to the e2e setup.
test.fixme('no violations on the signed-in pages (Task 12)', async ({ page }) => {
	for (const path of ['/', '/einstellungen', '/einstellungen/sicherheit', '/personen']) {
		await page.goto(path);

		expect(await violations(page), path).toStrictEqual([]);
	}
});
