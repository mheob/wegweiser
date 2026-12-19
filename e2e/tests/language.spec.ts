import { AxeBuilder } from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { API_PATHS } from '@wegweiser/shared';

import { exampleEmail, expect, newPersonContext, test } from '#support/fixtures';
import { acceptInvitation, invitePerson, openInvitation, setUpPasskey } from '#support/people';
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
		person.getByRole('link', { exact: true, name: 'Overview' }).filter({ visible: true }).first(),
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

/**
 * @param context - The context of a signed-in person.
 * @returns What `GET /api/me` answers.
 */
async function readMe(context: BrowserContext): Promise<unknown> {
	const response = await context.request.get(API_PATHS.me);
	const body: unknown = await response.json();
	return body;
}

/**
 * @param page - A page of the app.
 * @returns A number that is the same as long as the page has not been loaded again.
 */
async function loadMark(page: Page): Promise<number> {
	return page.evaluate(() => performance.timeOrigin);
}

/**
 * @param page - A page of the app.
 * @returns The language the page keeps on the device, as the settings store writes it.
 */
async function storedLanguage(page: Page): Promise<unknown> {
	return page.evaluate(() => {
		const stored: unknown = JSON.parse(globalThis.localStorage.getItem('wg.settings') ?? 'null');
		return typeof stored === 'object' && stored !== null && 'language' in stored
			? stored.language
			: null;
	});
}

test('a person changes the language in the settings and the app follows', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'anna.sample', 'settings-language'),
		name: 'Anna Sample',
		roles: ['property_management'],
	});
	const context = await newPersonContext(browser);
	const person = await context.newPage();
	await addVirtualAuthenticator(person);
	await acceptInvitation(person, link);
	await setUpPasskey(person);
	await person.goto('/einstellungen');

	await expect(person.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeVisible();

	const loaded = await loadMark(person);
	await person.getByRole('radio', { name: 'English' }).click();

	// The app switches without a reload.
	await expect(person.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
	await expect(person.locator('html[lang="en"]')).toHaveCount(1);
	await expect(person.getByRole('radio', { name: 'English' })).toBeChecked();

	expect(await loadMark(person)).toBe(loaded);

	// The server holds the language of the person.
	await expect.poll(async () => readMe(context)).toMatchObject({ locale: 'en' });

	await person.reload();

	await expect(person.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

	// And back to German.
	await person.getByRole('radio', { name: 'Deutsch' }).click();

	await expect(person.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeVisible();
	await expect(person.locator('html[lang="de"]')).toHaveCount(1);
	await expect.poll(async () => readMe(context)).toMatchObject({ locale: 'de' });

	await context.close();
});

test.describe('the language switch of the sign-in page', () => {
	test.use({ storageState: SIGNED_OUT });

	test('changes the language on this device and sends nothing to the API', async ({
		page,
	}, testInfo) => {
		const saves: string[] = [];
		page.on('request', (sent) => {
			if (sent.method() === 'PUT' && sent.url().includes('/api/me/')) saves.push(sent.url());
		});
		await page.goto('/anmelden');

		await expect(page.getByRole('heading', { level: 1, name: 'Anmelden' })).toBeVisible();

		const loaded = await loadMark(page);
		await page.getByRole('radio', { name: 'English' }).click();

		await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
		await expect(page.locator('html[lang="en"]')).toHaveCount(1);
		await expect(page.getByRole('group', { name: 'Language' })).toBeVisible();

		expect(await loadMark(page)).toBe(loaded);
		expect(await storedLanguage(page)).toBe('en');

		// The choice stays on the device for the next visit.
		await page.reload();

		await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();

		if (testInfo.project.name === 'phone') {
			// No horizontal scroll with the switch on a phone.
			const fits = await page.evaluate(
				() => document.documentElement.scrollWidth <= window.innerWidth,
			);

			expect(fits).toBe(true);
		}

		await page.getByRole('radio', { name: 'Deutsch' }).click();

		await expect(page.getByRole('heading', { level: 1, name: 'Anmelden' })).toBeVisible();
		expect(saves).toStrictEqual([]);
	});
});

test.describe('the browser language of a signed-out visitor', () => {
	test.use({ locale: 'en-GB', storageState: SIGNED_OUT });

	test('an English browser gets the sign-in page in English', async ({ page }) => {
		await page.goto('/anmelden');

		await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
		await expect(page.locator('html[lang="en"]')).toHaveCount(1);
		await expect(page.getByRole('radio', { name: 'English' })).toBeChecked();
	});

	test('a language stored on the device wins over the browser language', async ({ page }) => {
		await storeLanguage(page, 'de');
		await page.goto('/anmelden');

		await expect(page.getByRole('heading', { level: 1, name: 'Anmelden' })).toBeVisible();
		await expect(page.locator('html[lang="de"]')).toHaveCount(1);
	});
});

test.describe('an unknown browser language', () => {
	test.use({ locale: 'fr-FR', storageState: SIGNED_OUT });

	test('falls back to German on the sign-in page', async ({ page }) => {
		await page.goto('/anmelden');

		await expect(page.getByRole('heading', { level: 1, name: 'Anmelden' })).toBeVisible();
		await expect(page.locator('html[lang="de"]')).toHaveCount(1);
	});
});

test('a person invited in English can switch the invitation and the setup page', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'jane.sample', 'switch-pages'),
		locale: 'en',
		name: 'Jane Sample',
		roles: ['property_management'],
	});
	const context = await newPersonContext(browser);
	const person = await context.newPage();
	await openInvitation(person, link);

	// A German browser shows the invitation in German; the switch is on the page.
	await person.getByRole('radio', { name: 'English' }).click();

	await expect(
		person.getByRole('heading', { level: 1, name: 'Welcome to WEGweiser' }),
	).toBeVisible();

	// Switching the language does not use the invitation up.
	await person.getByRole('button', { name: 'Accept invitation' }).click();

	await expect(person.getByRole('heading', { level: 1, name: 'Set up access' })).toBeVisible();

	// During the setup the person is signed in, so the choice is saved on the server.
	await person.getByRole('radio', { name: 'Deutsch' }).click();

	await expect(person.getByRole('heading', { level: 1, name: 'Zugang einrichten' })).toBeVisible();
	await expect.poll(async () => readMe(context)).toMatchObject({ locale: 'de' });

	await context.close();
});

test('a language picked on the invitation page is kept after accepting', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	// Invited in English, the person picks German on the page: the choice, not the admin's guess,
	// is what the server holds afterwards.
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'jane.sample', 'pick-german'),
		locale: 'en',
		name: 'Jane Sample',
		roles: ['property_management'],
	});
	const context = await newPersonContext(browser);
	const person = await context.newPage();
	await openInvitation(person, link);

	// The page already shows German, so the person looks at English first and then picks German.
	await person.getByRole('radio', { name: 'English' }).click();

	await expect(
		person.getByRole('heading', { level: 1, name: 'Welcome to WEGweiser' }),
	).toBeVisible();

	await person.getByRole('radio', { name: 'Deutsch' }).click();

	await expect(
		person.getByRole('heading', { level: 1, name: 'Willkommen bei WEGweiser' }),
	).toBeVisible();

	await person.getByRole('button', { name: 'Einladung annehmen' }).click();

	await expect(person.getByRole('heading', { level: 1, name: 'Zugang einrichten' })).toBeVisible();
	await expect.poll(async () => readMe(context)).toMatchObject({ locale: 'de' });

	await context.close();
});

test('English picked on the invitation page of a person invited in German is kept', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'max.sample', 'pick-english'),
		name: 'Max Sample',
		roles: ['property_management'],
	});
	const context = await newPersonContext(browser);
	const person = await context.newPage();
	await openInvitation(person, link);
	await person.getByRole('radio', { name: 'English' }).click();

	await expect(
		person.getByRole('heading', { level: 1, name: 'Welcome to WEGweiser' }),
	).toBeVisible();

	await person.getByRole('button', { name: 'Accept invitation' }).click();

	await expect(person.getByRole('heading', { level: 1, name: 'Set up access' })).toBeVisible();
	await expect.poll(async () => readMe(context)).toMatchObject({ locale: 'en' });

	await context.close();
});
