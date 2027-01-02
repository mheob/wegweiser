import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { API_PATHS, INTRODUCTION_VERSION, meResponseSchema } from '@wegweiser/shared';

import { expectNoViolations } from '#support/axe';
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
const FIRST = { name: 'Wofür WEGweiser da ist' } as const;
const NAVIGATION = { name: 'So findest du dich zurecht' } as const;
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
 * Invites a person through the API, lets them accept and sets up a passkey, and leaves the tour
 * open.
 *
 * @param setup - What the person needs.
 * @param setup.browser - The `browser` fixture.
 * @param setup.link - Their invitation link.
 * @returns The person's context and page.
 */
async function personWithOpenTour(setup: {
	readonly browser: Browser;
	readonly link: string;
}): Promise<{ readonly context: BrowserContext; readonly page: Page }> {
	const context = await newPersonContext(setup.browser);
	const page = await context.newPage();
	await addVirtualAuthenticator(page);
	await acceptInvitation(page, setup.link);
	await setUpPasskey(page, { keepIntroduction: true });

	await expect(page.getByRole('dialog', FIRST)).toBeVisible();

	return { context, page };
}

/**
 * @param locator - An element on the page.
 * @returns Its box: the left, top, right and bottom edge.
 */
async function edges(locator: Locator): Promise<readonly [number, number, number, number]> {
	const box = await locator.boundingBox();
	if (box === null) throw new Error('The element has no box');
	return [box.x, box.y, box.x + box.width, box.y + box.height];
}

/**
 * @param page - A page with the tour on a step that has an element.
 * @param anchor - The name of the element (`data-tour`).
 */
async function expectRingOn(page: Page, anchor: string): Promise<void> {
	const ring = page.locator('.tour-ring');

	await expect(ring).toBeVisible();

	const [left, top, right, bottom] = await edges(ring);
	const [x, y, x2, y2] = await edges(page.locator(`[data-tour="${anchor}"]:visible`).first());

	// The ring surrounds the element with a small gap and nothing else.
	expect([left <= x + 1, top <= y + 1, right >= x2 - 1, bottom >= y2 - 1]).toStrictEqual([
		true,
		true,
		true,
		true,
	]);
}

/**
 * @param dialog - The open tour popover.
 * @param page - Its page.
 * @param colorScheme - The scheme to check.
 */
async function expectTourAccessible(
	dialog: Locator,
	page: Page,
	colorScheme: (typeof schemes)[number],
): Promise<void> {
	// Reduced motion turns the button transitions off, so axe reads the final colors and not a
	// frame in the middle of the 0.15 s color change.
	await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });

	await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);
	await expect(dialog).toBeVisible();

	await expectNoViolations(page, `tour (${colorScheme})`);
}

test('a new person sees the tour once, skips it and is not asked again', async ({
	browser,
	page,
}, testInfo) => {
	const email = exampleEmail(testInfo, 'paula.probe', 'tour');
	const link = await invitePersonOnPage(page, { email, name: 'Paula Probe', roles: ['Beirat'] });
	const context = await newPersonContext(browser);
	const person = await context.newPage();
	await acceptInvitation(person, link);
	const secret = await setUpPasswordAndApp(person, PASSWORD);
	await person.getByRole('button', { name: 'Später' }).click();

	await expect(person.getByRole('heading', OVERVIEW)).toBeVisible();

	const first = person.getByRole('dialog', FIRST);

	await expect(first).toBeVisible();
	await expect(first.getByText('Schritt 1 von 7')).toBeVisible();
	await expect(first.getByRole('heading')).toBeFocused();

	for (const scheme of schemes) await expectTourAccessible(first, person, scheme);

	await first.getByRole('button', { name: 'Weiter' }).click();

	const navigation = person.getByRole('dialog', NAVIGATION);

	await expect(navigation.getByText('Schritt 2 von 7')).toBeVisible();
	await expect(navigation.getByRole('heading')).toBeFocused();

	await expectRingOn(person, 'navigation');

	for (const scheme of schemes) await expectTourAccessible(navigation, person, scheme);

	await navigation.getByRole('button', { name: 'Zurück' }).click();

	await expect(person.getByRole('dialog', FIRST)).toBeVisible();

	await person.getByRole('dialog', FIRST).getByRole('button', { name: 'Überspringen' }).click();

	await expect(person.getByRole('dialog')).toHaveCount(0);
	await expect(person.locator('main')).toBeFocused();
	await expect.poll(async () => storedVersion(person)).toBe(INTRODUCTION_VERSION);

	await person.reload();

	await expect(person.getByRole('heading', OVERVIEW)).toBeVisible();
	await expect(person.getByRole('dialog')).toHaveCount(0);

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

test('Escape ends the tour and records it like skipping', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'max.muster', 'tour-escape'),
		name: 'Max Muster',
		roles: ['property_management'],
	});
	const { context, page } = await personWithOpenTour({ browser, link });

	await page.keyboard.press('Escape');

	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect.poll(async () => storedVersion(page)).toBe(INTRODUCTION_VERSION);

	await page.reload();

	await expect(page.getByRole('heading', OVERVIEW)).toBeVisible();
	await expect(page.getByRole('dialog')).toHaveCount(0);

	await context.close();
});

test('an admin is shown the people, a board member the providers and the maintenance', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const people = [
		{
			last: [{ anchor: 'people', heading: 'Personen einladen' }],
			name: 'Anna Admin',
			roles: ['admin'],
			steps: 6,
			tag: 'tour-admin',
		},
		{
			last: [
				{ anchor: 'providers', heading: 'Dienstleister' },
				{ anchor: 'maintenance', heading: 'Wartung' },
			],
			name: 'Bert Beirat',
			roles: ['board'],
			steps: 7,
			tag: 'tour-board',
		},
	] as const;

	for (const { last, name, roles, steps, tag } of people) {
		const link = await invitePerson(request, baseURL, {
			email: exampleEmail(testInfo, 'person.probe', tag),
			name,
			roles,
		});
		const { context, page } = await personWithOpenTour({ browser, link });
		const dialog = page.getByRole('dialog');

		await expect(dialog.getByText(`Schritt 1 von ${steps}`)).toBeVisible();

		for (let step = 1; step <= steps - last.length; step += 1)
			await dialog.getByRole('button', { name: 'Weiter' }).click();

		// The last steps. On a phone the providers and the maintenance are linked from the projects
		// page, which opens then.
		for (const [index, { anchor, heading }] of last.entries()) {
			if (index > 0) await dialog.getByRole('button', { name: 'Weiter' }).click();

			await expect(dialog.getByRole('heading', { exact: true, name: heading })).toBeVisible();

			await expectRingOn(page, anchor);
		}

		await dialog.getByRole('button', { name: 'Fertig' }).click();

		await expect(page.getByRole('dialog')).toHaveCount(0);

		await context.close();
	}
});

test('the help overview starts the tour again and leaves what is stored alone', async ({
	page,
}) => {
	const before = await storedVersion(page);
	await page.goto('/hilfe');
	const button = page.getByRole('button', { name: 'Einführung ansehen' });
	await button.click();
	const dialog = page.getByRole('dialog', FIRST);

	await expect(dialog).toBeVisible();

	await dialog.getByRole('button', { name: 'Überspringen' }).click();

	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(button).toBeFocused();
	expect(await storedVersion(page)).toBe(before);
});

test('on a narrow screen the buttons stay in view', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'max.muster', 'tour-narrow'),
		name: 'Max Muster',
		roles: ['admin'],
	});
	const context = await newPersonContext(browser);
	const page = await context.newPage();
	await page.setViewportSize({ height: 568, width: 320 });
	await addVirtualAuthenticator(page);
	await acceptInvitation(page, link);
	await setUpPasskey(page, { keepIntroduction: true });
	const dialog = page.getByRole('dialog', FIRST);

	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Weiter' })).toBeInViewport();
	await expect(dialog.getByRole('button', { name: 'Überspringen' })).toBeInViewport();

	await dialog.getByRole('button', { name: 'Weiter' }).click();

	await expect(page.getByRole('dialog', NAVIGATION)).toBeVisible();

	await expectRingOn(page, 'navigation');

	await expect(page.getByRole('button', { name: 'Weiter' })).toBeInViewport();

	await context.close();
});

test('the link to a guide ends the tour for good', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'max.muster', 'tour-link'),
		name: 'Max Muster',
		roles: ['board'],
	});
	const { context, page } = await personWithOpenTour({ browser, link });
	const dialog = page.getByRole('dialog');
	for (let step = 1; step < 4; step += 1)
		await dialog.getByRole('button', { name: 'Weiter' }).click();

	await dialog.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).click();

	await expect(page).toHaveURL(/\/hilfe\/settings-appearance$/u);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect.poll(async () => storedVersion(page)).toBe(INTRODUCTION_VERSION);

	await context.close();
});
