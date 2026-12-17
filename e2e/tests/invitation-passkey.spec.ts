import type { Page, Route } from '@playwright/test';
import { API_PATHS, type MeResponse, meResponseSchema } from '@wegweiser/shared';

import { exampleEmail, expect, newPersonContext, newPersonRequest, test } from '#support/fixtures';
import {
	acceptInvitation,
	invitePerson,
	invitePersonOnPage,
	openInvitation,
	setUpPasskey,
	signOut,
	tokenOf,
	writeHeaders,
} from '#support/people';
import { addVirtualAuthenticator } from '#support/virtual-authenticator';

const REGISTER_OPTIONS = '**/api/auth/passkey/generate-register-options**';
const SIGN_IN_OPTIONS = '**/api/auth/passkey/generate-authenticate-options**';
const OVERVIEW = { level: 1, name: 'Übersicht' } as const;
const EXPIRED = 'Dieser Link ist abgelaufen oder wurde schon benutzt.';
const REQUIRED = '"userVerification":"required"';

/**
 * Answers the passkey options of the server with `userVerification: 'discouraged'`: a client that
 * skips the fingerprint or PIN. The server must still refuse the passkey.
 *
 * @param route - The request for the options.
 */
async function withoutUserVerification(route: Route): Promise<void> {
	const response = await route.fetch();
	const options = await response.text();
	if (!options.includes(REQUIRED)) throw new Error('The options do not ask for user verification');
	const body = options.replaceAll(REQUIRED, '"userVerification":"discouraged"');
	await route.fulfill({ body, response });
}

/**
 * @param page - A page of the person.
 * @returns What `/api/me` says about the person.
 */
async function me(page: Page): Promise<MeResponse> {
	const response = await page.context().request.get(API_PATHS.me);
	return meResponseSchema.parse(await response.json());
}

test('an invited person sets up a passkey and signs in with it', async ({
	browser,
	page,
}, testInfo) => {
	const link = await invitePersonOnPage(page, {
		email: exampleEmail(testInfo, 'max.muster', 'passkey'),
		name: 'Max Muster',
		roles: ['Hausverwaltung'],
	});

	const context = await newPersonContext(browser);
	const person = await context.newPage();
	await addVirtualAuthenticator(person);
	const accepts: string[] = [];
	person.on('request', (request) => {
		if (new URL(request.url()).pathname === API_PATHS.acceptInvitation)
			accepts.push(request.method());
	});

	await openInvitation(person, link);
	await person.waitForLoadState('networkidle');

	expect(accepts, 'requests to the accept path before the click').toStrictEqual([]);

	await person.getByRole('button', { name: 'Einladung annehmen' }).click();

	// Hausverwaltung without Beirat: "Sie".
	await expect(person.getByText('Wie möchten Sie sich künftig anmelden?')).toBeVisible();
	expect(accepts).toStrictEqual(['POST']);

	await setUpPasskey(person);
	await signOut(person);
	await person.getByRole('button', { name: 'Mit Passkey anmelden' }).click();

	await expect(person.getByRole('heading', OVERVIEW)).toBeVisible();

	await openInvitation(person, link);
	await person.getByRole('button', { name: 'Einladung annehmen' }).click();

	await expect(person.getByRole('alert')).toContainText(EXPIRED);

	await context.close();
});

test('an invitation link works once, also for two requests at once', async ({
	baseURL,
	playwright,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'paula.probe', 'twice'),
		name: 'Paula Probe',
		roles: ['board'],
	});
	const clients = [await newPersonRequest(playwright), await newPersonRequest(playwright)];

	// Two clients against the same Postgres: the row lock of the first decides, the second finds the
	// link used.
	const responses = await Promise.all(
		clients.map(async (client) =>
			client.post(API_PATHS.acceptInvitation, {
				data: { token: tokenOf(link) },
				headers: writeHeaders(baseURL),
			}),
		),
	);
	const statuses = responses
		.map((response) => response.status())
		.toSorted((left, right) => left - right);

	expect(statuses).toStrictEqual([200, 400]);

	const refused = responses.find((response) => response.status() === 400);

	expect(await refused?.json()).toMatchObject({ code: 'INVITATION_INVALID' });

	await Promise.all(clients.map(async (client) => client.dispose()));
});

test('an authenticator without user verification cannot set up a passkey', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'max.muster', 'no-uv-setup'),
		name: 'Max Muster',
		roles: ['property_management'],
	});
	const context = await newPersonContext(browser);
	const person = await context.newPage();
	await addVirtualAuthenticator(person, { userVerification: false });
	await acceptInvitation(person, link);

	const options = person.waitForResponse(
		(response) =>
			new URL(response.url()).pathname === '/api/auth/passkey/generate-register-options',
	);
	await person.getByRole('button', { name: 'Passkey einrichten' }).click();

	// The server asks for user verification, so the browser refuses this authenticator.
	const registerOptions = await options;

	expect(await registerOptions.json()).toMatchObject({
		authenticatorSelection: { userVerification: 'required' },
	});
	await expect(person.getByRole('alert')).toContainText(
		'Das hat nicht geklappt oder wurde abgebrochen.',
	);

	// A client that skips the verification anyway: the server refuses the passkey itself.
	await person.route(REGISTER_OPTIONS, withoutUserVerification);
	const verification = person.waitForResponse(
		(response) => new URL(response.url()).pathname === '/api/auth/passkey/verify-registration',
	);
	await person.getByRole('button', { name: 'Passkey einrichten' }).click();

	const registration = await verification;

	expect(registration.status()).toBe(400);
	await expect(person.getByRole('alert')).toContainText(
		'Das hat nicht geklappt. Bitte später noch einmal versuchen.',
	);
	expect(await me(person)).toMatchObject({
		methods: { passkeys: 0 },
		setupComplete: false,
	});

	await context.close();
});

test('a passkey sign-in without user verification is refused', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'paula.probe', 'no-uv-sign-in'),
		name: 'Paula Probe',
		roles: ['board'],
	});
	const context = await newPersonContext(browser);
	const person = await context.newPage();
	const authenticator = await addVirtualAuthenticator(person);
	await acceptInvitation(person, link);
	await setUpPasskey(person);
	await signOut(person);

	// The fingerprint or PIN fails: the browser gives no passkey.
	await authenticator.setUserVerified(false);
	const options = person.waitForResponse(
		(response) =>
			new URL(response.url()).pathname === '/api/auth/passkey/generate-authenticate-options',
	);
	await person.getByRole('button', { name: 'Mit Passkey anmelden' }).click();

	const signInOptions = await options;

	expect(await signInOptions.json()).toMatchObject({ userVerification: 'required' });
	await expect(person.getByRole('alert')).toContainText(
		'Die Anmeldung mit dem Passkey hat nicht geklappt.',
	);

	// A client that skips the verification anyway: the server refuses the sign-in itself.
	await person.route(SIGN_IN_OPTIONS, withoutUserVerification);
	const verification = person.waitForResponse(
		(response) => new URL(response.url()).pathname === '/api/auth/passkey/verify-authentication',
	);
	await person.getByRole('button', { name: 'Mit Passkey anmelden' }).click();

	const authentication = await verification;

	expect(authentication.ok()).toBe(false);
	await expect(person.getByRole('alert')).toContainText(
		'Die Anmeldung mit dem Passkey hat nicht geklappt.',
	);
	await expect(person).toHaveURL(/\/anmelden$/u);

	const session = await context.request.get(API_PATHS.me);

	expect(session.status()).toBe(401);

	await context.close();
});
