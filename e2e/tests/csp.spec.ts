import type { BrowserContext, Page, Response } from '@playwright/test';

import { exampleEmail, expect, newPersonContext, test } from '#support/fixtures';
import { acceptInvitation, invitePerson, setUpPasskey } from '#support/people';
import { region, seedProject } from '#support/projects';
import { SIGNED_OUT } from '#support/stack';
import { addVirtualAuthenticator } from '#support/virtual-authenticator';

// What a page or a word processor puts on the clipboard: formats that stay, and what has to go.
const PASTED = [
	'<h2>Angebot</h2>',
	'<p style="color: red"><b>Frist</b> beachten</p>',
	'<table><tr><td>Zelle</td></tr></table>',
	'<img src="https://example.org/bild.png" alt="Bild">',
	'<p><a href="javascript:alert(1)">Verweis</a></p>',
].join('');

declare global {
	interface Window {
		/** The `securitypolicyviolation` events of the page, collected by the init script. */
		cspViolations?: string[];
	}
}

// A well-formed invitation token (43 characters), invented. The page sends nothing before a click.
const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789_-ABCDE';

/**
 * Collects the policy violations of every page of the context from its first script on.
 *
 * @param context - The browser context.
 */
async function collectViolations(context: BrowserContext): Promise<void> {
	await context.addInitScript(() => {
		window.cspViolations = [];
		document.addEventListener('securitypolicyviolation', (event) => {
			window.cspViolations?.push(`${event.violatedDirective}: ${event.blockedURI}`);
		});
	});
}

/**
 * @param page - The page.
 * @returns The violations of the page so far, after its requests have settled.
 */
async function violations(page: Page): Promise<string[]> {
	await page.waitForLoadState('networkidle');
	return page.evaluate(() => window.cspViolations ?? []);
}

/**
 * A page without the header would pass the violation check: the check proves nothing without it.
 *
 * @param response - The answer of the page's navigation.
 */
function expectPolicy(response: Response | null): void {
	const policy = response?.headers()['content-security-policy'];

	expect(policy, 'Content-Security-Policy').toBeDefined();
	expect(policy).toContain("script-src 'self'");
	expect(policy).toContain("require-trusted-types-for 'script'");
}

test.beforeEach(async ({ context }) => {
	await collectViolations(context);
});

test.describe('content security policy, signed out', () => {
	test.use({ storageState: SIGNED_OUT });

	test('no violations on the sign-in page @smoke', async ({ page }) => {
		expectPolicy(await page.goto('/anmelden'));

		await expect(page.getByRole('heading', { level: 1, name: 'Anmelden' })).toBeVisible();
		expect(await violations(page)).toStrictEqual([]);
	});

	test('no violations on the invitation page', async ({ page }) => {
		expectPolicy(await page.goto(`/einladung#${TOKEN}`));

		await expect(page.getByRole('button', { name: 'Einladung annehmen' })).toBeVisible();
		expect(await violations(page)).toStrictEqual([]);
	});
});

test('no violations on the signed-in pages', async ({ page }) => {
	const pages = [
		{ heading: 'Übersicht', path: '/' },
		{ heading: 'Einstellungen', path: '/einstellungen' },
		{ heading: 'Sicherheit', path: '/einstellungen/sicherheit' },
		{ heading: 'Personen', path: '/personen' },
	];
	for (const { heading, path } of pages) {
		expectPolicy(await page.goto(path));

		await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
		expect(await violations(page), path).toStrictEqual([]);
	}
});

// The QR code is an SVG the app builds, and the passkey ceremonies run the browser's WebAuthn API:
// both under the policy. A person of this test, so that the shared admin keeps their methods.
test('no violations while a person adds a passkey and an authenticator app', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'paula.probe', 'csp'),
		name: 'Paula Probe',
		roles: ['board'],
	});
	const context = await newPersonContext(browser);
	await collectViolations(context);
	const person = await context.newPage();
	await addVirtualAuthenticator(person);
	await acceptInvitation(person, link);
	await setUpPasskey(person);

	expect(await violations(person), 'setup').toStrictEqual([]);

	expectPolicy(await person.goto('/einstellungen/sicherheit'));
	const section = person.getByRole('region', { name: 'Passwort und Authenticator-App' });
	await section.getByRole('button', { name: 'Einrichten' }).click();
	await section.getByLabel('Passwort', { exact: true }).fill('Beispiel-Passwort-für-Tests');
	await section.getByLabel('Passwort wiederholen').fill('Beispiel-Passwort-für-Tests');
	await section.getByRole('button', { name: 'Weiter' }).click();

	await expect(
		section.getByRole('img', { name: 'QR-Code für die Authenticator-App' }),
	).toBeVisible();
	expect(await violations(person), 'authenticator app').toStrictEqual([]);

	// The first authenticator holds this person's passkey and would refuse a second one.
	const second = await context.newPage();
	await addVirtualAuthenticator(second);
	expectPolicy(await second.goto('/einstellungen/sicherheit'));
	await second.getByRole('button', { name: 'Passkey hinzufügen' }).click();

	await expect(second.getByText('Der Passkey wurde hinzugefügt.')).toBeVisible();
	expect(await violations(second), 'passkey').toStrictEqual([]);

	await context.close();
});

// The editor reads pasted HTML through its Trusted Types policy.
test('no violations while formatted text is pasted into a task, saved and shown again', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Text einfügen ${run}`;
	const { taskId } = await seedProject(request, baseURL, { project: `Richtlinie ${run}`, task });
	expectPolicy(await page.goto(`/aufgaben/${taskId}`));
	const panel = region(page, task);
	const description = panel.getByRole('textbox', { name: 'Beschreibung' });
	await description.click();
	await description.evaluate((element, html) => {
		const clipboardData = new DataTransfer();
		clipboardData.setData('text/html', html);
		element.dispatchEvent(
			new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }),
		);
	}, PASTED);

	await expect(description.locator('h1')).toHaveText('Angebot');

	const saved = page.waitForResponse((response) => response.request().method() === 'PATCH');
	await panel.getByLabel('Name', { exact: true }).click();

	const answer = await saved;

	expect(answer.status()).toBe(204);
	expect(await violations(page), 'paste and save').toStrictEqual([]);

	await page.reload();

	await expect(description.locator('h1')).toHaveText('Angebot');
	await expect(description.locator('strong')).toHaveText('Frist');
	await expect(description).toContainText('Zelle');
	await expect(description).toContainText('Verweis');
	await expect(description.locator('table, img:not(.ProseMirror-separator), a')).toHaveCount(0);
	expect(await violations(page), 'shown again').toStrictEqual([]);
});
