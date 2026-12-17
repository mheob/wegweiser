import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { API_PATHS } from '@wegweiser/shared';

import { exampleEmail, expect, newPersonContext, test } from '#support/fixtures';
import { invitePerson, openInvitation } from '#support/people';
import { SIGNED_OUT } from '#support/stack';
import { addVirtualAuthenticator } from '#support/virtual-authenticator';

const schemes = ['light', 'dark'] as const;

/**
 * Stores the language the way the app does, before the page's own scripts run.
 *
 * @param page - The page.
 * @param language - The stored value; any string, to try a language the app does not know.
 */
async function storeLanguage(page: Page, language: string): Promise<void> {
	await page.addInitScript((value) => {
		globalThis.localStorage.setItem('wg.settings', JSON.stringify({ language: value }));
	}, language);
}

/**
 * Opens the page in light and dark and checks it with axe against WCAG 2.2 AA once its heading has
 * rendered. A fresh load per scheme, as `a11y.spec.ts` does: the colors of a page that switches the
 * scheme under axe are still in a transition.
 *
 * @param page - The page.
 * @param target - The path and the English level-1 heading that shows the page has rendered.
 * @param target.heading - The heading.
 * @param target.path - The path.
 */
async function expectNoViolationsInBothSchemes(
	page: Page,
	target: { readonly heading: string; readonly path: string },
): Promise<void> {
	for (const colorScheme of schemes) {
		await page.emulateMedia({ colorScheme });
		await page.goto(target.path);

		await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);
		await expect(page.locator('html[lang="en"]')).toHaveCount(1);
		await expect(page.getByRole('heading', { level: 1, name: target.heading })).toBeVisible();

		await page.waitForLoadState('networkidle');

		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
			.analyze();

		expect(violations, `${target.path} in English (${colorScheme})`).toStrictEqual([]);
	}
}

// The texts below are English on purpose and literal: they must fail when the page shows German.

test.describe('signed out', () => {
	test.use({ storageState: SIGNED_OUT });

	test('the sign-in page speaks English when English is stored', async ({ page }) => {
		await storeLanguage(page, 'en');
		await page.goto('/anmelden');

		await expect(page.locator('html[lang="en"]')).toHaveCount(1);
		await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();

		await expectNoViolationsInBothSchemes(page, { heading: 'Sign in', path: '/anmelden' });
	});
});

test('a person invited in English sees the app in English', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'jane.sample', 'english'),
		locale: 'en',
		name: 'Jane Sample',
		roles: ['property_management'],
	});
	const context = await newPersonContext(browser);
	const person = await context.newPage();
	await addVirtualAuthenticator(person);

	// The invitation page is signed out, so the device decides its language: German. The person's
	// language applies once the session exists, so the pages after the click are English.
	await openInvitation(person, link);
	await person.getByRole('button', { name: 'Einladung annehmen' }).click();

	await expect(person).toHaveURL(/\/einrichten$/u);
	await expect(person.getByRole('heading', { level: 1, name: 'Set up access' })).toBeVisible();

	await person.getByRole('button', { name: 'Set up passkey' }).click();

	await expect(person.getByRole('heading', { name: 'All done' })).toBeVisible();

	await person.getByRole('button', { name: 'Later' }).click();

	await expect(person.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
	await expect(
		person.getByRole('link', { name: 'Overview' }).filter({ visible: true }).first(),
	).toBeVisible();
	await expect(person.locator('html[lang="en"]')).toHaveCount(1);

	await expectNoViolationsInBothSchemes(person, { heading: 'Overview', path: '/' });

	const me = await context.request.get(API_PATHS.me);

	expect(me.ok()).toBe(true);
	expect(await me.json()).toMatchObject({ locale: 'en' });

	await context.close();
});

test.describe('signed out with an unknown language', () => {
	test.use({ storageState: SIGNED_OUT });

	test('the sign-in page ignores a language the app does not know', async ({ page }) => {
		await storeLanguage(page, 'xx');
		await page.goto('/anmelden');

		await expect(page.locator('html[lang="de"]')).toHaveCount(1);
		await expect(page.getByRole('heading', { level: 1, name: 'Anmelden' })).toBeVisible();
	});
});
