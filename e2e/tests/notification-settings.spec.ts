import { exampleEmail, expect, newPersonContext, test } from '#support/fixtures';
import { invitePerson, setUpByApi } from '#support/people';

// A person of its own: the setting belongs to the account, and other tests share the admin's.
test('the e-mail setting is kept', async ({ baseURL, browser, request }, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'max.muster', 'notifications'),
		name: 'Max Muster',
		roles: ['property_management'],
	});
	const context = await newPersonContext(browser);
	await setUpByApi(context.request, { baseURL, link, password: 'Beispiel-Passwort-1c' });
	const page = await context.newPage();
	await page.goto('/einstellungen');
	const group = page.getByRole('group', { name: 'Benachrichtigungen per E-Mail' });

	await expect(group.getByRole('radio', { name: 'Einmal täglich um 7 Uhr' })).toBeChecked();
	// The stack has no mail service.
	await expect(page.getByText('Der E-Mail-Versand ist noch nicht eingerichtet.')).toBeVisible();

	await group.getByRole('radio', { name: 'Sofort' }).check();

	await expect(page.getByText('Gespeichert.')).toBeVisible();

	await page.reload();

	await expect(group.getByRole('radio', { name: 'Sofort' })).toBeChecked();

	await context.close();
});
