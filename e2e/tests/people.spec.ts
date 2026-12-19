import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';

import { exampleEmail, expect, newPersonContext, test } from '#support/fixtures';
import {
	acceptInvitation,
	invitePersonOnPage,
	openInvitation,
	readLinkPanel,
	setUpPasskey,
} from '#support/people';
import { addVirtualAuthenticator } from '#support/virtual-authenticator';

/** A person the test invited and set up with a passkey, signed in in a context of their own. */
interface SignedInPerson {
	readonly context: BrowserContext;
	readonly page: Page;
}

/**
 * @param admin - The people page.
 * @param email - The person's unique address: names repeat, as all tests share one list.
 * @returns The person's row.
 */
function rowOf(admin: Page, email: string): Locator {
	return admin.getByRole('row').filter({ hasText: email });
}

/**
 * Invites a person on the people page; the person accepts in a new context and sets up a passkey.
 *
 * @param admin - The admin's page.
 * @param browser - The `browser` fixture.
 * @param person - The person.
 * @param person.email - The e-mail address.
 * @param person.name - The name.
 * @param person.roles - The labels of the roles.
 * @returns The person's context and page, on the overview.
 */
async function setUpPerson(
	admin: Page,
	browser: Browser,
	person: { readonly email: string; readonly name: string; readonly roles: readonly string[] },
): Promise<SignedInPerson> {
	const link = await invitePersonOnPage(admin, person);
	const context = await newPersonContext(browser);
	const page = await context.newPage();
	await addVirtualAuthenticator(page);
	await acceptInvitation(page, link);
	await setUpPasskey(page);
	// The list on the admin's page still shows the open invitation.
	await admin.reload();

	await expect(rowOf(admin, person.email)).toContainText('Aktiv');

	return { context, page };
}

/**
 * Deactivates a person on the people page and waits for the new state.
 *
 * @param admin - The people page.
 * @param email - The person's address.
 */
async function deactivate(admin: Page, email: string): Promise<void> {
	const row = rowOf(admin, email);
	await row.getByRole('button', { name: 'Deaktivieren' }).click();
	await admin
		.getByRole('dialog', { name: 'Person deaktivieren' })
		.getByRole('button', { name: 'Deaktivieren' })
		.click();

	await expect(row).toContainText('Deaktiviert');
}

test("a reset ends the person's sessions", async ({ browser, page }, testInfo) => {
	const email = exampleEmail(testInfo, 'max.muster', 'reset');
	const person = await setUpPerson(page, browser, {
		email,
		name: 'Max Muster',
		roles: ['Hausverwaltung'],
	});
	const row = rowOf(page, email);
	await row.getByRole('button', { name: 'Zugang zurücksetzen' }).click();
	await page
		.getByRole('dialog', { name: 'Zugang zurücksetzen' })
		.getByRole('button', { name: 'Zurücksetzen' })
		.click();
	await readLinkPanel(page, 'Max Muster');

	await expect(row).toContainText(/Einladung offen bis \d{2}\.\d{2}\.\d{4}/u);

	await person.page.goto('/einstellungen');

	await expect(person.page).toHaveURL(/\/anmelden\?ziel=%2Feinstellungen$/u);
	await expect(person.page.getByRole('heading', { level: 1, name: 'Anmelden' })).toBeVisible();

	await person.context.close();
});

test('deactivation locks the person out', async ({ browser, page }, testInfo) => {
	const email = exampleEmail(testInfo, 'paula.probe', 'deactivate');
	const person = await setUpPerson(page, browser, {
		email,
		name: 'Paula Probe',
		roles: ['Beirat'],
	});
	// A set-up person has used their link; an invited person still has an open one.
	const invitedEmail = exampleEmail(testInfo, 'max.muster', 'deactivate-invited');
	const invitedLink = await invitePersonOnPage(page, {
		email: invitedEmail,
		name: 'Max Muster',
		roles: ['Hausverwaltung'],
	});

	await deactivate(page, email);
	await deactivate(page, invitedEmail);
	await person.page.goto('/');

	await expect(person.page).toHaveURL(/\/anmelden$/u);

	// The passkey still exists, but it signs nobody in.
	await person.page.getByRole('button', { name: 'Mit Passkey anmelden' }).click();

	await expect(person.page.getByRole('alert')).toContainText(
		'Die Anmeldung mit dem Passkey hat nicht geklappt.',
	);
	await expect(person.page).toHaveURL(/\/anmelden$/u);

	const invitedContext = await newPersonContext(browser);
	const invited = await invitedContext.newPage();
	await openInvitation(invited, invitedLink);
	await invited.getByRole('button', { name: 'Einladung annehmen' }).click();

	await expect(invited.getByRole('alert')).toContainText(
		'Dieser Link ist abgelaufen oder wurde schon benutzt.',
	);

	await person.context.close();
	await invitedContext.close();
});

test('a new role changes the navigation', async ({ browser, page }, testInfo) => {
	const email = exampleEmail(testInfo, 'max.muster', 'new-role');
	const person = await setUpPerson(page, browser, {
		email,
		name: 'Max Muster',
		roles: ['Hausverwaltung'],
	});
	const peopleLink = person.page.getByRole('link', { name: 'Personen' }).filter({ visible: true });

	await expect(
		person.page.getByRole('link', { exact: true, name: 'Übersicht' }).filter({ visible: true }),
	).toBeVisible();
	await expect(peopleLink).toHaveCount(0);

	await rowOf(page, email).getByRole('button', { name: 'Rollen ändern' }).click();
	const dialog = page.getByRole('dialog', { name: 'Rollen von Max Muster' });
	await dialog.getByRole('checkbox', { name: 'Admin' }).check();
	await dialog.getByRole('button', { name: 'Speichern' }).click();

	await expect(dialog).toBeHidden();
	await expect(rowOf(page, email)).toContainText('Admin');

	await person.page.reload();

	await expect(peopleLink).toBeVisible();

	await peopleLink.click();

	await expect(person.page.getByRole('heading', { level: 1, name: 'Personen' })).toBeVisible();

	await person.context.close();
});

test('the people table fits a phone with large text', async ({ page }, testInfo) => {
	test.skip(testInfo.project.name !== 'phone', 'phone only');

	await page.goto('/einstellungen');
	await page.getByRole('radio', { name: 'Groß' }).check();
	await page.goto('/personen');

	await expect(page.locator('html[data-textsize="large"]')).toHaveCount(1);
	await expect(page.getByRole('table')).toBeVisible();

	const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

	expect(fits).toBe(true);
});
