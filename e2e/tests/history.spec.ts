import type { Locator, Page } from '@playwright/test';

import { exampleEmail, expect, test } from '#support/fixtures';
import { deactivate, invitePersonOnPage, rowOf } from '#support/people';

/**
 * Opens the history from the people page. All tests share one history, so a test names its entries.
 *
 * @param page - A page of an admin.
 */
async function openHistory(page: Page): Promise<void> {
	await page.goto('/personen');
	await page.getByRole('link', { name: 'Verlauf der Rechte' }).click();

	await expect(page).toHaveURL(/\/personen\/verlauf$/u);
	await expect(page.getByRole('heading', { level: 1, name: 'Verlauf der Rechte' })).toBeVisible();
	await expect(page.getByRole('table')).toBeVisible();
}

/**
 * @param page - The history.
 * @param texts - What the entry says, in any column.
 * @returns The rows with all of these texts.
 */
function entries(page: Page, ...texts: readonly string[]): Locator {
	let rows = page.getByRole('row');
	for (const text of texts) rows = rows.filter({ hasText: text });
	return rows;
}

test('a role change shows in the history', async ({ page }, testInfo) => {
	const email = exampleEmail(testInfo, 'max.muster', 'history');
	// The history shows names, not addresses: a name of its own finds the entry of this run.
	const name = `Max Muster ${testInfo.project.name} ${testInfo.retry}`;
	await invitePersonOnPage(page, { email, name, roles: ['Hausverwaltung'] });
	await rowOf(page, email).getByRole('button', { name: 'Rollen ändern' }).click();
	const dialog = page.getByRole('dialog', { name: `Rollen von ${name}` });
	await dialog.getByRole('checkbox', { name: 'Hausverwaltung' }).uncheck();
	await dialog.getByRole('checkbox', { name: 'Beirat' }).check();
	await dialog.getByRole('button', { name: 'Speichern' }).click();

	await expect(dialog).toBeHidden();

	await openHistory(page);
	const changed = entries(page, name, 'Rollen geändert von Hausverwaltung auf Beirat');

	await expect(changed).toHaveCount(1);
	await expect(changed.getByRole('cell').nth(0)).toContainText('Erika Beispiel');
	await expect(changed.getByRole('cell').nth(2)).toContainText(name);
	await expect(entries(page, name, 'Eingeladen als Hausverwaltung')).toHaveCount(1);
});

test("deleting a deactivated person's data", async ({ page }, testInfo) => {
	const email = exampleEmail(testInfo, 'paula.probe', 'delete');
	const name = `Paula Probe ${testInfo.project.name} ${testInfo.retry}`;
	const reason = `Löschantrag vom 03.02.2027 (${testInfo.project.name} ${testInfo.retry})`;
	await invitePersonOnPage(page, { email, name, roles: ['Beirat'] });
	await deactivate(page, email);
	await rowOf(page, email).getByRole('button', { name: 'Persönliche Daten löschen' }).click();
	const dialog = page.getByRole('dialog', { name: `Persönliche Daten von ${name} löschen` });
	await dialog.getByLabel('Grund').fill(reason);
	await dialog.getByRole('button', { name: 'Endgültig löschen' }).click();

	await expect(page.getByText('Die persönlichen Daten sind gelöscht.')).toBeVisible();
	await expect(rowOf(page, email)).toHaveCount(0);

	await openHistory(page);

	await expect(entries(page, 'Persönliche Daten gelöscht', 'Gelöschte Person', reason)).toHaveCount(
		1,
	);
	// The earlier entries of the person name nobody either.
	await expect(entries(page, 'Gelöschte Person', 'Deaktiviert').first()).toBeVisible();
	await expect(page.getByText(name)).toHaveCount(0);
});
