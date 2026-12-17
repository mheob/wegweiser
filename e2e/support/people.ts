import { type APIRequestContext, type Locator, type Page, expect } from '@playwright/test';
import {
	API_PATHS,
	type Person,
	type Role,
	invitationLinkResponseSchema,
	personListResponseSchema,
} from '@wegweiser/shared';

import { freshTotpCode, totpSecretOf } from '#support/totp';

/** A person a test invites: invented name and address, roles by their key. */
interface NewPerson {
	readonly email: string;
	readonly name: string;
	readonly roles: readonly Role[];
}

/** A write through the API: the path, the body and the headers. */
interface Write {
	readonly data: object;
	readonly headers: { readonly Origin: string };
	readonly url: string;
}

// Links of invitations and resets sign a person in. The helpers here return them and never put them
// into a step title, an error message or a log line.

/**
 * The `Origin` header of a write: the API refuses writes without it (`OriginGuard`, Better Auth's
 * CSRF check), and an API client sends none of its own.
 *
 * @param baseURL - The `baseURL` fixture.
 * @returns The header.
 */
function writeHeaders(baseURL: string | undefined): { readonly Origin: string } {
	if (baseURL === undefined) throw new Error('baseURL is not set');
	return { Origin: new URL(baseURL).origin };
}

/**
 * Invites a person through the API, as an admin.
 *
 * @param request - An API client of an admin.
 * @param baseURL - The `baseURL` fixture.
 * @param person - The person.
 * @returns The invitation link.
 */
async function invitePerson(
	request: APIRequestContext,
	baseURL: string | undefined,
	person: NewPerson,
): Promise<string> {
	const response = await request.post(API_PATHS.users, {
		data: person,
		headers: writeHeaders(baseURL),
	});
	if (!response.ok()) throw new Error(`Inviting failed: ${response.status()}`);
	return invitationLinkResponseSchema.parse(await response.json()).link;
}

/**
 * Lists the people, as an admin.
 *
 * @param request - An API client of an admin.
 * @returns The people.
 */
async function listPeople(request: APIRequestContext): Promise<Person[]> {
	const response = await request.get(API_PATHS.users);
	if (!response.ok()) throw new Error(`Listing the people failed: ${response.status()}`);
	return personListResponseSchema.parse(await response.json()).people;
}

/**
 * @param link - An invitation link.
 * @returns The token from its fragment.
 */
function tokenOf(link: string): string {
	return new URL(link).hash.slice(1);
}

/**
 * Reads the link the people page shows after an invitation, a reset or a reactivation.
 *
 * @param page - The people page.
 * @param name - The name of the person the link is for.
 * @returns The link.
 */
async function readLinkPanel(page: Page, name: string): Promise<string> {
	const field = page.getByRole('textbox', { name: `Link für ${name}` });
	await expect(field).toBeVisible();
	return field.inputValue();
}

/**
 * Invites a person on the people page, as an admin, and reads the link from the link panel.
 *
 * @param page - A page of an admin.
 * @param person - The person; the roles are ticked by their labels.
 * @param person.email - The e-mail address.
 * @param person.name - The name.
 * @param person.roles - The labels of the roles, for example `Hausverwaltung`.
 * @returns The invitation link.
 */
async function invitePersonOnPage(
	page: Page,
	person: { readonly email: string; readonly name: string; readonly roles: readonly string[] },
): Promise<string> {
	await page.goto('/personen');
	await page.getByRole('button', { name: 'Person einladen' }).click();
	const dialog = page.getByRole('dialog', { name: 'Person einladen' });
	await dialog.getByLabel('Name').fill(person.name);
	await dialog.getByLabel('E-Mail-Adresse').fill(person.email);
	for (const role of person.roles) await dialog.getByRole('checkbox', { name: role }).check();
	await dialog.getByRole('button', { name: 'Einladen' }).click();
	return readLinkPanel(page, person.name);
}

/**
 * Opens an invitation link. Through the page, so that the link is in no step title and in no error
 * message of a failed navigation.
 *
 * @param page - The page of the invited person.
 * @param link - The link.
 */
async function openInvitation(page: Page, link: string): Promise<void> {
	try {
		await page.evaluate((href) => {
			window.location.assign(href);
		}, link);
	} catch {
		throw new Error('Opening the invitation link failed');
	}
	await expect(
		page.getByRole('heading', { level: 1, name: /^(?:Willkommen bei WEGweiser|Einladung)$/u }),
	).toBeVisible();
	// The page removes the token from the address at once.
	await expect(page).toHaveURL(/\/einladung$/u);
}

/**
 * Opens an invitation link and accepts it: the setup page follows.
 *
 * @param page - The page of the invited person.
 * @param link - The link.
 */
async function acceptInvitation(page: Page, link: string): Promise<void> {
	await openInvitation(page, link);
	await page.getByRole('button', { name: 'Einladung annehmen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Zugang einrichten' })).toBeVisible();
	await expect(page).toHaveURL(/\/einrichten$/u);
}

/**
 * On the setup page: sets up a passkey with the page's virtual authenticator, chooses `Später` and
 * waits for the overview.
 *
 * @param page - The setup page.
 */
async function setUpPasskey(page: Page): Promise<void> {
	await page.getByRole('button', { name: 'Passkey einrichten' }).click();
	await expect(page.getByRole('heading', { name: 'Geschafft' })).toBeVisible();
	await page.getByRole('button', { name: 'Später' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
}

/**
 * Reads the secret the page shows for manual entry in an authenticator app.
 *
 * @param section - The section `Passwort und Authenticator-App`.
 * @returns The secret in Base32, without the spaces that group it.
 */
async function readSecret(section: Locator): Promise<string> {
	const shown = section.getByText('Oder diesen Schlüssel von Hand eingeben:').locator('strong');
	await expect(shown).toBeVisible();
	const grouped = await shown.textContent();
	return (grouped ?? '').replaceAll(/\s/gu, '');
}

/**
 * Sets up password and authenticator app in the section of that name, on the setup page or the
 * security page: password twice, then the code for the secret shown for manual entry.
 *
 * @param page - The page.
 * @param password - The new password.
 * @returns The secret of the authenticator app, without spaces.
 */
async function setUpPasswordAndApp(page: Page, password: string): Promise<string> {
	const section = page.getByRole('region', { name: 'Passwort und Authenticator-App' });
	await section.getByLabel('Passwort', { exact: true }).fill(password);
	await section.getByLabel('Passwort wiederholen').fill(password);
	await section.getByRole('button', { name: 'Weiter' }).click();
	const secret = await readSecret(section);
	await section.getByLabel('Code aus der Authenticator-App').fill(await freshTotpCode(secret));
	await section.getByRole('button', { name: 'Bestätigen' }).click();
	return secret;
}

/**
 * Signs out with the button of the shell (side navigation or, on a phone, the header).
 *
 * @param page - A page in the shell.
 */
async function signOut(page: Page): Promise<void> {
	await page.getByRole('button', { name: 'Abmelden' }).filter({ visible: true }).first().click();
	await expect(page).toHaveURL(/\/anmelden$/u);
}

/**
 * Sends a write through the API and fails with the step's name when it is refused.
 *
 * @param request - The API client.
 * @param step - What the write does, for the error message.
 * @param write - The write.
 * @returns The body of the answer.
 */
async function writeOk(request: APIRequestContext, step: string, write: Write): Promise<unknown> {
	const response = await request.post(write.url, { data: write.data, headers: write.headers });
	if (!response.ok()) throw new Error(`${step} failed: ${response.status()}`);
	// Some writes answer 204 without a body.
	const body = await response.text();
	const parsed: unknown = body === '' ? undefined : JSON.parse(body);
	return parsed;
}

/**
 * Accepts an invitation and sets up password and authenticator app, all through the API: a person
 * whose setup is complete, for tests that need one without the pages.
 *
 * @param request - A signed-out API client of the person; it keeps the session.
 * @param setup - The setup.
 * @param setup.baseURL - The `baseURL` fixture.
 * @param setup.link - The invitation link.
 * @param setup.password - The new password.
 */
async function setUpByApi(
	request: APIRequestContext,
	setup: { readonly baseURL: string | undefined; readonly link: string; readonly password: string },
): Promise<void> {
	const headers = writeHeaders(setup.baseURL);
	const { password } = setup;
	const token = tokenOf(setup.link);
	await writeOk(request, 'Accepting', {
		data: { token },
		headers,
		url: API_PATHS.acceptInvitation,
	});
	await writeOk(request, 'Creating the password', {
		data: { password },
		headers,
		url: API_PATHS.accountPassword,
	});
	const enabled = await writeOk(request, 'Adding the app', {
		data: { password },
		headers,
		url: '/api/auth/two-factor/enable',
	});
	const uri =
		typeof enabled === 'object' && enabled !== null && 'totpURI' in enabled ? enabled.totpURI : '';
	const code = await freshTotpCode(totpSecretOf(String(uri)));
	await writeOk(request, 'Confirming the app', {
		data: { code },
		headers,
		url: '/api/auth/two-factor/verify-totp',
	});
}

export {
	type NewPerson,
	acceptInvitation,
	invitePerson,
	invitePersonOnPage,
	listPeople,
	openInvitation,
	readLinkPanel,
	setUpByApi,
	setUpPasskey,
	setUpPasswordAndApp,
	signOut,
	tokenOf,
	writeHeaders,
};
