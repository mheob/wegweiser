import { API_PATHS } from '@wegweiser/shared';

import { exampleEmail, expect, newPersonContext, test } from '#support/fixtures';
import {
	acceptInvitation,
	invitePerson,
	invitePersonOnPage,
	setUpPasskey,
	signOut,
} from '#support/people';
import { SIGNED_OUT } from '#support/stack';
import { addVirtualAuthenticator } from '#support/virtual-authenticator';

const OVERVIEW = { level: 1, name: 'Übersicht' } as const;

test.describe('signed out', () => {
	test.use({ storageState: SIGNED_OUT });

	test('signed-out visitors land on the sign-in page @smoke', async ({ page }) => {
		await page.goto('/');

		await expect(page).toHaveURL(/\/anmelden$/u);
		await expect(page.getByRole('heading', { level: 1, name: 'Anmelden' })).toBeVisible();
	});

	test('the api refuses requests without a session @smoke', async ({ request }) => {
		const response = await request.get(API_PATHS.me);

		expect(response.status()).toBe(401);
		expect(await response.json()).toStrictEqual({ error: 'unauthenticated' });
	});

	// Three sign-ins per 10 seconds and client address (Better Auth's rule for `/sign-in/*`).
	test('a fourth quick sign-in from one address is refused', async ({ page }) => {
		await page.goto('/anmelden');
		await page.getByLabel('E-Mail-Adresse').fill('niemand@example.org');
		await page.getByLabel('Passwort', { exact: true }).fill('falsches-Beispiel-Passwort');
		const alert = page.getByRole('alert');
		const submit = page.getByRole('button', { exact: true, name: 'Anmelden' });

		for (let attempt = 1; attempt <= 3; attempt += 1) {
			const answer = page.waitForResponse(
				(response) => new URL(response.url()).pathname === '/api/auth/sign-in/email',
			);
			await submit.click();

			const response = await answer;

			expect(response.status(), `attempt ${attempt}`).toBe(401);
			await expect(alert).toContainText('E-Mail-Adresse oder Passwort stimmen nicht.');
		}

		await submit.click();

		await expect(alert).toContainText(
			'Zu viele Versuche. Bitte in einer Minute noch einmal versuchen.',
		);
	});
});

test('the people page is for admins only', async ({ browser, page }, testInfo) => {
	const link = await invitePersonOnPage(page, {
		email: exampleEmail(testInfo, 'paula.probe', 'board'),
		name: 'Paula Probe',
		roles: ['Beirat'],
	});
	const context = await newPersonContext(browser);
	const person = await context.newPage();
	await addVirtualAuthenticator(person);
	await acceptInvitation(person, link);
	await setUpPasskey(person);

	await expect(
		person.getByRole('link', { name: 'Personen' }).filter({ visible: true }),
	).toHaveCount(0);

	await person.goto('/personen');

	await expect(person.getByRole('heading', OVERVIEW)).toBeVisible();
	await expect(person).toHaveURL(/\/$/u);

	const people = await context.request.get(API_PATHS.users);

	expect(people.status()).toBe(403);

	await context.close();
});

test('a person with an open setup always lands on the setup page', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'max.muster', 'setup-open'),
		name: 'Max Muster',
		roles: ['property_management'],
	});
	const context = await newPersonContext(browser);
	const person = await context.newPage();
	await acceptInvitation(person, link);

	for (const path of [
		'/',
		'/einstellungen',
		'/einstellungen/sicherheit',
		'/personen',
		'/anmelden',
	]) {
		await person.goto(path);

		await expect(person, path).toHaveURL(/\/einrichten$/u);
		await expect(
			person.getByRole('heading', { level: 1, name: 'Zugang einrichten' }),
		).toBeVisible();
	}

	await context.close();
});

test('after the sign-in, a person returns to the page they asked for', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'paula.probe', 'return'),
		name: 'Paula Probe',
		roles: ['board'],
	});
	const context = await newPersonContext(browser);
	const person = await context.newPage();
	await addVirtualAuthenticator(person);
	await acceptInvitation(person, link);
	await setUpPasskey(person);
	await signOut(person);

	await person.goto('/einstellungen/sicherheit');

	await expect(person).toHaveURL(
		`/anmelden?ziel=${encodeURIComponent('/einstellungen/sicherheit')}`,
	);

	await person.getByRole('button', { name: 'Mit Passkey anmelden' }).click();

	await expect(person).toHaveURL(/\/einstellungen\/sicherheit$/u);
	await expect(person.getByRole('heading', { level: 1, name: 'Sicherheit' })).toBeVisible();

	await context.close();
});
