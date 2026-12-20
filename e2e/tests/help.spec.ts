import { expect, test } from '#support/fixtures';
import { SIGNED_OUT } from '#support/stack';

// Signed in as the admin of the setup project, except where a test says otherwise.

test('the help opens from the top bar and shows the admin guides to an admin', async ({ page }) => {
	await page.goto('/');

	// On a phone the link is the icon alone; its name is the word either way.
	await page.getByRole('banner').getByRole('link', { name: 'Hilfe' }).click();

	await expect(page).toHaveURL(/\/hilfe$/u);
	await expect(page.getByRole('heading', { level: 1, name: 'Hilfe' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Die Sprache wechseln' })).toBeVisible();

	await page.getByRole('link', { name: 'Eine Person einladen' }).click();

	await expect(page).toHaveURL(/\/hilfe\/admin-invite$/u);
	await expect(page.getByRole('heading', { level: 1, name: 'Eine Person einladen' })).toBeVisible();
	await expect(
		page.getByRole('listitem').filter({ hasText: 'Person einladen' }).first(),
	).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Kontakt bei Problemen' })).toBeVisible();
	await expect(page.getByRole('link', { name: /^E-Mail an /u })).toHaveAttribute(
		'href',
		/^mailto:/u,
	);
});

test.describe('signed out', () => {
	test.use({ storageState: SIGNED_OUT });

	test('the sign-in help opens without a session and shows nothing internal', async ({ page }) => {
		await page.goto('/anmelden');
		await page.getByRole('link', { name: 'Hilfe zur Anmeldung' }).click();

		await expect(page).toHaveURL(/\/hilfe$/u);
		await expect(page.getByRole('heading', { level: 1, name: 'Hilfe' })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Mit Passkey anmelden' })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Die Sprache wechseln' })).toHaveCount(0);
		await expect(page.getByRole('link', { name: 'Eine Person einladen' })).toHaveCount(0);

		await page.getByRole('link', { name: 'Mit Passkey anmelden' }).click();

		await expect(page).toHaveURL(/\/hilfe\/sign-in-passkey$/u);
		await expect(
			page.getByRole('heading', { level: 1, name: 'Mit Passkey anmelden' }),
		).toBeVisible();
		await expect(page.getByRole('link', { name: /^E-Mail an /u })).toHaveAttribute(
			'href',
			/^mailto:/u,
		);
	});

	test('the glossary shows only the public terms', async ({ page }) => {
		await page.goto('/hilfe/begriffe');

		await expect(page.getByRole('term').filter({ hasText: 'Passkey' })).toBeVisible();
		await expect(page.getByRole('term').filter({ hasText: 'Hausverwaltung' })).toHaveCount(0);
	});

	test('a guide that is not public sends a visitor to the sign-in page', async ({ page }) => {
		await page.goto('/hilfe/settings-language');

		await expect(page).toHaveURL(/\/anmelden\?ziel=/u);
		expect(new URL(page.url()).searchParams.get('ziel')).toBe('/hilfe/settings-language');
		await expect(page.getByRole('heading', { level: 1, name: 'Anmelden' })).toBeVisible();
	});

	test('the help API route answers only with the address', async ({ request }) => {
		const response = await request.get('/api/contact');

		expect(response.status()).toBe(200);

		expect(await response.json()).toStrictEqual({ contactEmail: expect.any(String) });
	});
});
