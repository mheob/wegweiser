import {
	type APIRequestContext,
	type APIResponse,
	type Locator,
	type Page,
	expect,
} from '@playwright/test';
import {
	API_PATHS,
	INTRODUCTION_VERSION,
	type Locale,
	type Person,
	type Role,
	invitationLinkResponseSchema,
	personListResponseSchema,
} from '@wegweiser/shared';

import { freshTotpCode, totpSecretOf } from '#support/totp';

/** A person a test invites: invented name and address, roles by their key. */
interface NewPerson {
	readonly email: string;
	/** The person's language; left out, the server chooses German. */
	readonly locale?: Locale;
	readonly name: string;
	readonly roles: readonly Role[];
}

/** A write through the API: the path, the body and the headers. */
interface Write {
	readonly data: object;
	readonly headers: { readonly Origin: string };
	readonly url: string;
}

// Links of invitations and resets sign a person in, and an authenticator app's secret makes its codes.
// The helpers here return them and never put them into a step title, an error message or a log line:
// no assertion gets a value that holds them (a failed matcher prints what it received), no `goto`
// gets a link, and answers are parsed with a fixed error message.

/**
 * Reads the JSON body of an answer. `JSON.parse` would quote the body in its error message.
 *
 * @param response - The answer.
 * @param step - What the request did, for the error message.
 * @returns The body, or `undefined` for an answer without one (204).
 * @throws {Error} When the body is not JSON; the message names the step only.
 */
async function readJson(response: APIResponse, step: string): Promise<unknown> {
	const body = await response.text();
	if (body === '') return undefined;
	try {
		const parsed: unknown = JSON.parse(body);
		return parsed;
	} catch {
		throw new Error(`${step}: the answer is no JSON`);
	}
}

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
	// The schema's errors name fields and types, never the values.
	return invitationLinkResponseSchema.parse(await readJson(response, 'Inviting')).link;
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
 * @param admin - The people page.
 * @param email - The person's unique address: names repeat, as all tests share one list.
 * @returns The person's row.
 */
function rowOf(admin: Page, email: string): Locator {
	return admin.getByRole('row').filter({ hasText: email });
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
	// The page removes the token from the address at once. Not with `toHaveURL`: when it fails, it
	// prints the address it received, with the token.
	await expect
		.poll(() => new URL(page.url()).hash === '', { message: 'the page removes the token' })
		.toBe(true);
	await expect.poll(() => new URL(page.url()).pathname).toBe('/einladung');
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
 * Skips the guided tour every new person sees on their first page after the setup. A test that ends
 * a setup on the overview calls it, or the tour's dim and popover lie over the page and in the way.
 *
 * @param page - The page of a person who has just finished the setup.
 */
async function dismissIntroduction(page: Page): Promise<void> {
	// The first step: the property management starts with the projects, everyone else with the purpose.
	const dialog = page.getByRole('dialog', {
		name: /^(?:Wofür WEGweiser da ist|Projekte und Aufgaben)$/u,
	});
	await expect(dialog).toBeVisible();
	// Wait for the answer, or the next step (a sign-out, a saved session, a navigation) could abort
	// the recording.
	const recorded = page.waitForResponse(
		(response) => new URL(response.url()).pathname === API_PATHS.meIntroduction,
	);
	await dialog.getByRole('button', { name: 'Überspringen' }).click();
	const answer = await recorded;
	expect(answer.ok()).toBe(true);
	await expect(dialog).toBeHidden();
}

/**
 * On the setup page: sets up a passkey with the page's virtual authenticator, chooses `Später`, waits
 * for the overview and skips the guided tour.
 *
 * @param page - The setup page.
 * @param options - `keepIntroduction` leaves the tour open, for a test about it.
 * @param options.keepIntroduction - Whether to leave the tour open.
 */
async function setUpPasskey(
	page: Page,
	options: { readonly keepIntroduction?: boolean } = {},
): Promise<void> {
	await page.getByRole('button', { name: 'Passkey einrichten' }).click();
	await expect(page.getByRole('heading', { name: 'Geschafft' })).toBeVisible();
	await page.getByRole('button', { name: 'Später' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
	if (options.keepIntroduction !== true) await dismissIntroduction(page);
}

/**
 * Reads the secret the page shows for manual entry in an authenticator app.
 *
 * @param section - The section `Passwort und Authenticator-App`.
 * @returns The secret in Base32, without the spaces that group it.
 */
async function readSecret(section: Locator): Promise<string> {
	// The code field comes with the secret. Waiting on the secret itself would put it into the message
	// of a failed assertion (`locator resolved to <strong>…</strong>`).
	await expect(section.getByLabel('Code aus der Authenticator-App')).toBeVisible();
	const shown = section.getByText('Oder diesen Schlüssel von Hand eingeben:').locator('strong');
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
 * Signs out with the button of the shell: the user card from 960 px, the account block of the
 * settings page below it (a phone has no other one).
 *
 * @param page - A page in the shell.
 */
async function signOut(page: Page): Promise<void> {
	await page.goto('/einstellungen');
	await expect(page.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeVisible();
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
	return readJson(response, step);
}

/**
 * Records the introduction for the signed-in person: their first page would start the guided tour,
 * which a test about something else does not want in the way.
 *
 * @param request - The API client of the person.
 * @param headers - The headers of a write.
 */
async function recordIntroduction(
	request: APIRequestContext,
	headers: { readonly Origin: string },
): Promise<void> {
	const response = await request.put(API_PATHS.meIntroduction, {
		data: { version: INTRODUCTION_VERSION },
		headers,
	});
	if (!response.ok()) throw new Error(`Recording the introduction failed: ${response.status()}`);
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
	await recordIntroduction(request, headers);
}

export {
	type NewPerson,
	acceptInvitation,
	deactivate,
	dismissIntroduction,
	invitePerson,
	invitePersonOnPage,
	listPeople,
	openInvitation,
	readLinkPanel,
	rowOf,
	setUpByApi,
	setUpPasskey,
	setUpPasswordAndApp,
	signOut,
	tokenOf,
	writeHeaders,
};
