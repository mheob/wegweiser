import type { Locator, Page } from '@playwright/test';
import { API_PATHS } from '@wegweiser/shared';

import { exampleEmail, expect, newPersonContext, newPersonRequest, test } from '#support/fixtures';
import {
	acceptInvitation,
	dismissIntroduction,
	invitePerson,
	invitePersonOnPage,
	setUpByApi,
	setUpPasswordAndApp,
	signOut,
} from '#support/people';
import { freshTotpCode } from '#support/totp';

// An invented password for invented people of the local stack.
const PASSWORD = 'Beispiel-Passwort-für-Tests';
const OVERVIEW = { level: 1, name: 'Übersicht' } as const;

/**
 * Signs in on the sign-in page with e-mail and password, up to the question for the code.
 *
 * @param page - The sign-in page.
 * @param email - The e-mail address.
 * @returns The field for the code.
 */
async function signInWithPassword(page: Page, email: string): Promise<Locator> {
	await page.getByLabel('E-Mail-Adresse').fill(email);
	await page.getByLabel('Passwort', { exact: true }).fill(PASSWORD);
	await page.getByRole('button', { exact: true, name: 'Anmelden' }).click();
	const code = page.getByLabel('Code aus der Authenticator-App');

	await expect(code).toBeVisible();

	return code;
}

test('an invited person sets up password and authenticator app', async ({
	browser,
	page,
}, testInfo) => {
	const email = exampleEmail(testInfo, 'paula.probe', 'password');
	const link = await invitePersonOnPage(page, { email, name: 'Paula Probe', roles: ['Beirat'] });

	const context = await newPersonContext(browser);
	const person = await context.newPage();
	await acceptInvitation(person, link);

	await expect(person.getByText('Wie möchtest du dich künftig anmelden?')).toBeVisible();

	const secret = await setUpPasswordAndApp(person, PASSWORD);

	await expect(person.getByRole('heading', { name: 'Geschafft' })).toBeVisible();

	await person.getByRole('button', { name: 'Später' }).click();

	await expect(person.getByRole('heading', OVERVIEW)).toBeVisible();

	await dismissIntroduction(person);
	await signOut(person);
	const code = await signInWithPassword(person, email);
	await code.fill(await freshTotpCode(secret));
	await person.getByRole('button', { name: 'Bestätigen' }).click();

	await expect(person.getByRole('heading', OVERVIEW)).toBeVisible();

	await context.close();
});

test('a wrong code is refused', async ({ baseURL, browser, playwright, request }, testInfo) => {
	const email = exampleEmail(testInfo, 'max.muster', 'wrong-code');
	const link = await invitePerson(request, baseURL, {
		email,
		name: 'Max Muster',
		roles: ['property_management'],
	});
	const setup = await newPersonRequest(playwright);
	await setUpByApi(setup, { baseURL, link, password: PASSWORD });
	await setup.dispose();

	const context = await newPersonContext(browser);
	const person = await context.newPage();
	await person.goto('/anmelden');
	const code = await signInWithPassword(person, email);
	await code.fill('000000');
	await person.getByRole('button', { name: 'Bestätigen' }).click();

	await expect(person.getByRole('alert')).toContainText(
		'Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben.',
	);
	await expect(person).toHaveURL(/\/anmelden$/u);

	const session = await context.request.get(API_PATHS.me);

	expect(session.status()).toBe(401);

	await context.close();
});
