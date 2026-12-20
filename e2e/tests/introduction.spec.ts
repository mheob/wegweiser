import { AxeBuilder } from '@axe-core/playwright';
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { API_PATHS, INTRODUCTION_VERSION, meResponseSchema } from '@wegweiser/shared';

import { exampleEmail, expect, newPersonContext, test } from '#support/fixtures';
import {
	acceptInvitation,
	invitePerson,
	invitePersonOnPage,
	setUpPasskey,
	setUpPasswordAndApp,
} from '#support/people';
import { freshTotpCode } from '#support/totp';
import { addVirtualAuthenticator } from '#support/virtual-authenticator';

// An invented password for invented people of the local stack.
const PASSWORD = 'Beispiel-Passwort-für-Tests';
const OVERVIEW = { level: 1, name: 'Übersicht' } as const;
const DIALOG = { name: 'Willkommen bei WEGweiser' } as const;
const schemes = ['light', 'dark'] as const;

/**
 * @param page - A page of the person.
 * @returns The introduction version `/api/me` reports for the person.
 */
async function storedVersion(page: Page): Promise<number> {
	const response = await page.context().request.get(API_PATHS.me);
	return meResponseSchema.parse(await response.json()).introductionVersion;
}

/**
 * Invites a person through the API, lets them accept and sets up a passkey, and leaves the welcome
 * dialog open.
 *
 * @param setup - What the person needs.
 * @param setup.baseURL - The `baseURL` fixture.
 * @param setup.browser - The `browser` fixture.
 * @param setup.email - The person's address.
 * @param setup.link - Their invitation link.
 * @returns The person's context and page.
 */
async function personWithOpenDialog(setup: {
	readonly browser: Browser;
	readonly link: string;
}): Promise<{ readonly context: BrowserContext; readonly page: Page }> {
	const context = await newPersonContext(setup.browser);
	const page = await context.newPage();
	await addVirtualAuthenticator(page);
	await acceptInvitation(page, setup.link);
	await setUpPasskey(page, { keepIntroduction: true });

	await expect(page.getByRole('dialog', DIALOG)).toBeVisible();

	return { context, page };
}

/**
 * @param dialog - The open welcome dialog.
 * @param page - Its page.
 * @param colorScheme - The scheme to check.
 */
async function expectNoViolations(
	dialog: Locator,
	page: Page,
	colorScheme: (typeof schemes)[number],
): Promise<void> {
	// Reduced motion turns the button transitions off, so axe reads the final colours and not a
	// frame in the middle of the 0.15 s colour change.
	await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });

	await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);
	await expect(dialog).toBeVisible();

	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
		.analyze();

	expect(violations, `welcome dialog (${colorScheme})`).toStrictEqual([]);
}

test('a new person sees the welcome dialog once, skips it and is not asked again', async ({
	browser,
	page,
}, testInfo) => {
	const email = exampleEmail(testInfo, 'paula.probe', 'welcome');
	const link = await invitePersonOnPage(page, { email, name: 'Paula Probe', roles: ['Beirat'] });
	const context = await newPersonContext(browser);
	const person = await context.newPage();
	await acceptInvitation(person, link);
	const secret = await setUpPasswordAndApp(person, PASSWORD);
	await person.getByRole('button', { name: 'Später' }).click();

	await expect(person.getByRole('heading', OVERVIEW)).toBeVisible();

	const dialog = person.getByRole('dialog', DIALOG);

	await expect(dialog).toBeVisible();
	await expect(dialog.getByText('Schritt 1 von 4')).toBeVisible();

	for (const scheme of schemes) await expectNoViolations(dialog, person, scheme);

	await dialog.getByRole('button', { name: 'Weiter' }).click();

	await expect(dialog.getByText('Schritt 2 von 4')).toBeVisible();

	await dialog.getByRole('button', { name: 'Zurück' }).click();

	await expect(dialog.getByText('Schritt 1 von 4')).toBeVisible();

	await dialog.getByRole('button', { name: 'Überspringen' }).click();

	await expect(dialog).toBeHidden();
	await expect(person.locator('main')).toBeFocused();
	await expect.poll(async () => storedVersion(person)).toBe(INTRODUCTION_VERSION);

	await person.reload();

	await expect(person.getByRole('heading', OVERVIEW)).toBeVisible();
	await expect(dialog).toHaveCount(0);

	// A second device: a new browser context signs in with password and code.
	const second = await newPersonContext(browser);
	const other = await second.newPage();
	await other.goto('/anmelden');
	await other.getByLabel('E-Mail-Adresse').fill(email);
	await other.getByLabel('Passwort', { exact: true }).fill(PASSWORD);
	await other.getByRole('button', { exact: true, name: 'Anmelden' }).click();
	await other.getByLabel('Code aus der Authenticator-App').fill(await freshTotpCode(secret));
	await other.getByRole('button', { name: 'Bestätigen' }).click();

	await expect(other.getByRole('heading', OVERVIEW)).toBeVisible();
	await expect(other.getByRole('dialog')).toHaveCount(0);

	await second.close();
	await context.close();
});

test('Escape records the introduction like skipping it', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'max.muster', 'welcome-escape'),
		name: 'Max Muster',
		roles: ['property_management'],
	});
	const { context, page } = await personWithOpenDialog({ browser, link });

	await page.keyboard.press('Escape');

	await expect(page.getByRole('dialog', DIALOG)).toBeHidden();
	await expect.poll(async () => storedVersion(page)).toBe(INTRODUCTION_VERSION);

	await page.reload();

	await expect(page.getByRole('heading', OVERVIEW)).toBeVisible();
	await expect(page.getByRole('dialog')).toHaveCount(0);

	await context.close();
});

test('an admin learns where to invite people, a board member does not', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const people = [
		{ name: 'Anna Admin', roles: ['admin'], steps: 5, tag: 'welcome-admin' },
		{ name: 'Bert Beirat', roles: ['board'], steps: 4, tag: 'welcome-board' },
	] as const;

	for (const { name, roles, steps, tag } of people) {
		const link = await invitePerson(request, baseURL, {
			email: exampleEmail(testInfo, 'person.probe', tag),
			name,
			roles,
		});
		const { context, page } = await personWithOpenDialog({ browser, link });
		const dialog = page.getByRole('dialog', DIALOG);

		await expect(dialog.getByText(`Schritt 1 von ${steps}`)).toBeVisible();

		for (let step = 1; step < steps; step += 1)
			await dialog.getByRole('button', { name: 'Weiter' }).click();

		await expect(dialog.getByText('Personen einladen')).toHaveCount(roles[0] === 'admin' ? 1 : 0);

		await dialog.getByRole('button', { name: 'Fertig' }).click();

		await expect(dialog).toBeHidden();

		await context.close();
	}
});

test('the help overview opens the introduction again and leaves what is stored alone', async ({
	page,
}) => {
	const before = await storedVersion(page);
	await page.goto('/hilfe');
	const button = page.getByRole('button', { name: 'Einführung ansehen' });
	await button.click();
	const dialog = page.getByRole('dialog', DIALOG);

	await expect(dialog).toBeVisible();

	await dialog.getByRole('button', { name: 'Überspringen' }).click();

	await expect(dialog).toBeHidden();
	await expect(button).toBeFocused();
	expect(await storedVersion(page)).toBe(before);
});

test('on a narrow screen with the large text the buttons stay in view', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'max.muster', 'welcome-narrow'),
		name: 'Max Muster',
		roles: ['admin'],
	});
	const context = await newPersonContext(browser);
	const page = await context.newPage();
	await page.addInitScript(() => {
		globalThis.localStorage.setItem('wg.settings', '{"textSize":"large"}');
	});
	await page.setViewportSize({ height: 568, width: 320 });
	await addVirtualAuthenticator(page);
	await acceptInvitation(page, link);
	await setUpPasskey(page, { keepIntroduction: true });
	const dialog = page.getByRole('dialog', DIALOG);

	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Weiter' })).toBeInViewport();
	await expect(dialog.getByRole('button', { name: 'Überspringen' })).toBeInViewport();

	await context.close();
});

test('the link to a guide closes the introduction for good', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'max.muster', 'welcome-link'),
		name: 'Max Muster',
		roles: ['board'],
	});
	const { context, page } = await personWithOpenDialog({ browser, link });
	const dialog = page.getByRole('dialog', DIALOG);
	for (let step = 1; step < 4; step += 1)
		await dialog.getByRole('button', { name: 'Weiter' }).click();

	await dialog.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).click();

	await expect(page).toHaveURL(/\/hilfe\/settings-appearance$/u);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect.poll(async () => storedVersion(page)).toBe(INTRODUCTION_VERSION);

	await context.close();
});
