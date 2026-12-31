import { API_PATHS } from '@wegweiser/shared';

import { expectNoViolations } from '#support/axe';
import { seedField, seedFilled, seedValue } from '#support/fields';
import { exampleEmail, expect, test } from '#support/fixtures';
import { tabTo } from '#support/keyboard';
import { expectFitsNarrow, useNarrowLargeText } from '#support/narrow';
import { writeHeaders } from '#support/people';
import { member, region, seedProject, seedTask } from '#support/projects';
import { changeProvider, openProviders, providersEntry, seedProvider } from '#support/providers';

// Signed in as the first admin, who is on the Beirat too, except where a person of their own is set
// up. The projects and the workers share one list, so every test searches for its own companies.
// Companies, people and numbers are invented.

const schemes = ['light', 'dark'] as const;

test('a company is created, found, changed, archived, brought back and deleted', async ({
	page,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const company = `Müller & Söhne ${run}`;
	const person = `Özlem Beispiel ${run}`;
	const count = page.getByText('1 Dienstleister', { exact: true });
	const search = page.getByLabel('Firma, Gewerk oder Kontakt suchen');
	const row = page.getByRole('row').filter({ hasText: company });

	// From the sidebar, or on the phone through the projects page.
	await openProviders(page);
	await page.getByRole('button', { name: 'Dienstleister anlegen' }).click();
	const form = page.getByRole('dialog', { name: 'Dienstleister anlegen' });
	await form.getByLabel('Firma').fill(`  ${company} `);
	const trades = form.getByRole('combobox', { name: 'Gewerke' });
	await trades.fill('Heizung');
	await trades.press('Enter');
	await trades.pressSequentially('Sanitär,');

	await expect(form.getByRole('list', { name: 'Eingetragene Gewerke' })).toContainText('Sanitär');

	await form.getByLabel('Telefon').fill('0800 / 555-01 01');
	await form.getByLabel('Adresse', { exact: true }).fill('Musterweg 3\n12345 Musterstadt');
	await form.getByRole('button', { name: 'Kontakt hinzufügen' }).click();
	const first = form.getByRole('group', { name: 'Kontakt 1' });
	await first.getByLabel('Name').fill(person);
	await first.getByLabel('Funktion').fill('Kundendienst');
	await form.getByRole('button', { name: 'Kontakt hinzufügen' }).click();
	const second = form.getByRole('group', { name: 'Kontakt 2' });
	await second.getByLabel('Name').fill('Max Muster');
	await second.getByLabel('E-Mail-Adresse').fill('max@example');
	await form.getByRole('button', { exact: true, name: 'Anlegen' }).click();

	// A typo keeps the form open with everything typed.
	await expect(second.getByText('Bitte eine gültige E-Mail-Adresse eingeben.')).toBeVisible();
	await expect(second.getByLabel('E-Mail-Adresse')).toBeFocused();

	await second.getByLabel('E-Mail-Adresse').fill('max@example.org');
	await form.getByRole('button', { exact: true, name: 'Anlegen' }).click();

	await expect(page.getByRole('heading', { exact: true, level: 1, name: company })).toBeVisible();
	await expect(page.locator('#provider-status')).toHaveText(`„${company}“ ist angelegt.`);
	await expect(page).toHaveURL(/\/dienstleister\/[\da-f-]{36}$/u);
	await expect(region(page, 'Angaben')).toContainText('Heizung, Sanitär');
	await expect(
		region(page, 'Angaben').getByRole('link', { name: '+49 800 5550101' }),
	).toHaveAttribute('href', 'tel:+498005550101');

	const contacts = region(page, 'Kontakte').getByRole('listitem');

	await expect(contacts).toHaveCount(2);

	await page.getByRole('link', { name: 'Alle Dienstleister' }).click();
	await search.fill(person.toUpperCase());

	await expect(count).toBeVisible();
	await expect(row).toContainText('Heizung, Sanitär');

	await page.getByLabel('Gewerk', { exact: true }).selectOption('Sanitär');

	await expect(count).toBeVisible();

	await row.getByRole('link', { name: company }).click();
	await page.getByRole('button', { name: 'Bearbeiten' }).click();
	const editing = page.getByRole('dialog', { name: 'Dienstleister bearbeiten' });
	await editing.getByRole('button', { name: 'Kontakt entfernen: Max Muster' }).click();
	await editing.getByLabel('Notiz').fill('Wartung im Herbst');
	await editing.getByRole('button', { name: 'Speichern' }).click();

	await expect(page.locator('#provider-status')).toHaveText('Die Änderungen sind gespeichert.');
	await expect(contacts).toHaveCount(1);
	await expect(contacts).toContainText(person);
	await expect(region(page, 'Angaben')).toContainText('Wartung im Herbst');

	await page.getByRole('button', { name: 'Archivieren' }).click();
	await page
		.getByRole('dialog', { name: `„${company}“ archivieren?` })
		.getByRole('button', { name: 'Archivieren' })
		.click();

	await expect(page.locator('#provider-archived')).toContainText('Firma und Gewerke bleiben.');

	await page.getByRole('link', { name: 'Alle Dienstleister' }).click();
	await search.fill(company);

	await expect(page.getByText('Unter den archivierten gibt es Treffer.')).toBeVisible();

	await page.getByLabel('Archivierte anzeigen').check();

	await expect(row).toContainText('Archiviert');

	await row.getByRole('link', { name: company }).click();
	await page.getByRole('button', { name: 'Zurückholen' }).click();

	await expect(page.locator('#provider-status')).toHaveText(
		'Der Dienstleister ist nicht mehr archiviert.',
	);
	await expect(page.locator('#provider-archived')).toHaveCount(0);

	await page.getByRole('button', { name: 'Löschen' }).click();
	await page
		.getByRole('dialog', { name: `„${company}“ löschen?` })
		.getByRole('button', { name: 'Löschen' })
		.click();

	await expect(page).toHaveURL(/\/dienstleister$/u);
	await expect(page.getByText(`„${company}“ ist gelöscht.`)).toBeVisible();
	await expect(row).toHaveCount(0);
});

test('a company is kept with the keyboard alone', async ({ baseURL, page, request }, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const company = `Tastenwerk ${run}`;
	// The list is never empty then, and the button stays in its place.
	await seedProvider(request, baseURL, { company: `Nachbar von Tastenwerk ${run}` });
	await page.goto('/projekte');

	await expect(page.getByRole('heading', { level: 1, name: 'Projekte' })).toBeVisible();

	await tabTo(page, providersEntry(page));
	await page.keyboard.press('Enter');
	await tabTo(page, page.getByRole('button', { name: 'Dienstleister anlegen' }));
	await page.keyboard.press('Enter');
	const form = page.getByRole('dialog', { name: 'Dienstleister anlegen' });

	await expect(form.getByLabel('Firma')).toBeFocused();

	await page.keyboard.type(company);
	await tabTo(page, form.getByRole('combobox', { name: 'Gewerke' }));
	await page.keyboard.type('Dach,Fassade');
	await page.keyboard.press('Enter');

	await expect(
		form.getByRole('list', { name: 'Eingetragene Gewerke' }).getByRole('listitem'),
	).toHaveCount(2);

	await tabTo(page, form.getByRole('button', { name: 'Kontakt hinzufügen' }));
	await page.keyboard.press('Enter');
	const name = form.getByRole('group', { name: 'Kontakt 1' }).getByLabel('Name');

	await expect(name).toBeFocused();

	await page.keyboard.type('Pia Probe');

	// Escape asks before anything typed is lost.
	await page.keyboard.press('Escape');
	const question = page.getByRole('dialog', { name: 'Eingaben verwerfen?' });
	await tabTo(page, question.getByRole('button', { name: 'Weiter bearbeiten' }));
	await page.keyboard.press('Enter');

	await expect(question).toHaveCount(0);
	await expect(name).toBeFocused();
	await expect(name).toHaveValue('Pia Probe');

	await tabTo(page, form.getByRole('button', { exact: true, name: 'Anlegen' }));
	await page.keyboard.press('Enter');

	await expect(page.getByRole('heading', { exact: true, level: 1, name: company })).toBeVisible();
	await expect(page.locator('#provider-status')).toBeFocused();

	const archive = page.locator('#provider-archive');
	await tabTo(page, archive);
	await page.keyboard.press('Enter');
	const archiving = page.getByRole('dialog', { name: `„${company}“ archivieren?` });
	await tabTo(page, archiving.getByRole('button', { name: 'Archivieren' }));
	await page.keyboard.press('Enter');

	await expect(archive).toHaveText('Zurückholen');

	await tabTo(page, archive);
	await page.keyboard.press('Enter');

	await expect(archive).toHaveText('Archivieren');

	await tabTo(page, page.locator('#provider-delete'));
	await page.keyboard.press('Enter');
	const deleting = page.getByRole('dialog', { name: `„${company}“ löschen?` });
	await tabTo(page, deleting.getByRole('button', { name: 'Löschen' }));
	await page.keyboard.press('Enter');

	const deleted = page.getByRole('status').filter({ hasText: `„${company}“ ist gelöscht.` });

	await expect(deleted).toBeFocused();
});

test('a second save does not drop the contact someone else added', async ({
	baseURL,
	browser,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const company = `Zweitschrift ${run}`;
	const id = await seedProvider(request, baseURL, { company });
	await page.goto(`/dienstleister/${id}`);
	await page.getByRole('button', { name: 'Bearbeiten' }).click();
	const form = page.getByRole('dialog', { name: 'Dienstleister bearbeiten' });
	await form.getByLabel('Notiz').fill('Nur vormittags');

	const management = await member({
		baseURL,
		browser,
		email: exampleEmail(testInfo, 'max.muster', 'providers'),
		name: `Max Muster ${run}`,
		request,
		role: 'property_management',
	});
	const added = { email: null, name: 'Pia Probe', phone: null, role: null };
	await changeProvider(management.context.request, baseURL, {
		id,
		values: { contacts: [added] },
	});
	await management.context.close();

	await form.getByRole('button', { name: 'Speichern' }).click();

	await expect(form.getByRole('alert')).toContainText('in der Zwischenzeit geändert');
	await expect(form.getByLabel('Notiz')).toHaveValue('Nur vormittags');

	await form.getByRole('button', { name: 'Aktuellen Stand laden' }).click();
	await page
		.getByRole('dialog', { name: 'Eingaben ersetzen?' })
		.getByRole('button', { name: 'Aktuellen Stand laden' })
		.click();

	await expect(form.getByRole('group', { name: 'Kontakt 1' }).getByLabel('Name')).toHaveValue(
		'Pia Probe',
	);

	await form.getByLabel('Notiz').fill('Nur vormittags');
	await form.getByRole('button', { name: 'Speichern' }).click();

	await expect(form).toHaveCount(0);
	await expect(region(page, 'Kontakte')).toContainText('Pia Probe');
	await expect(region(page, 'Angaben')).toContainText('Nur vormittags');
});

test('a company shows its tasks and is not deleted while a task names it', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const company = `Vielbeschäftigt ${run}`;
	const names = { project: `Aufzugsanlage ${run}`, task: `Seil tauschen ${run}` };
	const { providerId, sectionId, projectId, taskId, fields } = await seedFilled(request, baseURL, {
		company,
		names,
	});
	const done = `Seil bestellen ${run}`;
	const doneId = await seedTask(request, baseURL, { name: done, projectId, sectionId });
	await seedValue(request, baseURL, {
		fieldId: fields.provider,
		request: { type: 'provider', value: providerId },
		taskId: doneId,
	});
	const completed = await request.post(`${API_PATHS.tasks}/${doneId}/complete`, {
		headers: writeHeaders(baseURL),
	});

	expect(completed.ok()).toBe(true);

	// The list counts the open one, the page shows both.
	await openProviders(page);
	await page.getByLabel('Firma, Gewerk oder Kontakt suchen').fill(company);
	const row = page.getByRole('row').filter({ hasText: company });

	await expect(row.getByRole('cell').last()).toHaveText('1');

	await row.getByRole('link', { name: company }).click();
	const tasks = region(page, 'Aufgaben');
	const link = tasks.getByRole('link', { name: names.task });

	await expect(tasks.getByRole('table', { name: 'Offen' })).toContainText(names.task);
	await expect(tasks.getByRole('table', { name: 'Offen' })).toContainText(names.project);
	await expect(tasks.getByRole('table', { name: 'Erledigt' })).toContainText(done);

	// From a task back to the company, with the focus where it was.
	await link.click();

	await expect(page).toHaveURL(new RegExp(`/aufgaben/${taskId}$`, 'u'));

	await page.getByRole('button', { name: 'Schließen' }).click();

	await expect(page).toHaveURL(new RegExp(`/dienstleister/${providerId}$`, 'u'));
	await expect(link).toBeFocused();

	await page.getByRole('button', { name: 'Löschen' }).click();
	const dialog = page.getByRole('dialog', { name: `„${company}“ löschen?` });
	await dialog.getByRole('button', { name: 'Löschen' }).click();

	await expect(page.getByText('Diese Firma steht noch in Aufgaben')).toBeVisible();

	// Archived, it stays in the task with a mark and cannot be chosen anew.
	const archived = await request.post(`${API_PATHS.providers}/${providerId}/archive`, {
		headers: writeHeaders(baseURL),
	});

	expect(archived.ok()).toBe(true);

	await page.goto(`/aufgaben/${taskId}`);
	const field = region(page, names.task).getByLabel('Firma');

	await expect(field.locator('option:checked')).toHaveText(`${company} (Archiviert)`);

	await field.selectOption({ label: 'Keine Angabe' });

	await expect(field.locator('option').filter({ hasText: company })).toHaveCount(0);
});

test('house staff find neither entry nor page nor answer', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const company = `Verborgen ${run}`;
	const id = await seedProvider(request, baseURL, { company, phone: '+49 800 5550109' });
	const { context, page } = await member({
		baseURL,
		browser,
		email: exampleEmail(testInfo, 'otto.muster', 'providers'),
		name: `Otto Muster ${run}`,
		request,
		role: 'house_staff',
	});
	await page.goto('/projekte');

	await expect(page.getByRole('heading', { level: 1, name: 'Projekte' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Dienstleister' })).toHaveCount(0);

	for (const path of ['/dienstleister', `/dienstleister/${id}`]) {
		await page.goto(path);

		await expect(page).toHaveURL((url) => url.pathname === '/');
		await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
		await expect(page.getByText(company)).toHaveCount(0);
	}

	await page.goto('/hilfe');

	await expect(page.getByRole('link', { name: 'Projekte und Rechte' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Dienstleister pflegen' })).toHaveCount(0);

	const api = context.request;
	const headers = writeHeaders(baseURL);
	const answers = [
		await api.get(API_PATHS.providers),
		await api.get(`${API_PATHS.providers}/${id}`),
		await api.delete(`${API_PATHS.providers}/${id}`, { headers }),
	];

	for (const answer of answers) {
		expect(answer.status()).toBe(403);
		expect(await answer.text()).not.toContain('555');
	}

	await context.close();
});

test('no axe violations on the service providers in light and dark', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const company = `Sichtprobe ${run}`;
	const id = await seedProvider(request, baseURL, {
		address: 'Musterweg 3\n12345 Musterstadt',
		company,
		contacts: [
			{ email: 'pia@example.org', name: 'Pia Probe', phone: '+49 800 5550102', role: 'Büro' },
		],
		email: 'info@example.org',
		note: 'Wartung im Herbst',
		phone: '+49 800 5550101',
		trades: ['Heizung', 'Sanitär'],
	});
	const task = `Brenner prüfen ${run}`;
	const { projectId, taskId } = await seedProject(request, baseURL, {
		project: `Heizraum ${run}`,
		task,
	});
	const field = { name: 'Firma', type: 'provider' } as const;
	await seedValue(request, baseURL, {
		fieldId: await seedField(request, baseURL, projectId, field),
		request: { type: 'provider', value: id },
		taskId,
	});
	const archivedId = await seedProvider(request, baseURL, { company: `Archivprobe ${run}` });
	const archived = await request.post(`${API_PATHS.providers}/${archivedId}/archive`, {
		headers: writeHeaders(baseURL),
	});

	expect(archived.ok()).toBe(true);

	for (const colorScheme of schemes) {
		const label = (state: string): string => `${state} (${colorScheme})`;
		await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
		await page.goto('/dienstleister');

		await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);

		await page.getByLabel('Archivierte anzeigen').check();

		await expect(page.getByRole('link', { name: `Archivprobe ${run}` })).toBeVisible();

		await expectNoViolations(page, label('service providers'));

		await page.goto(`/dienstleister/${archivedId}`);

		await expect(page.locator('#provider-archived')).toBeVisible();

		await expectNoViolations(page, label('archived service provider'));

		await page.goto(`/dienstleister/${id}`);

		await expect(region(page, 'Kontakte')).toContainText('Pia Probe');
		await expect(region(page, 'Aufgaben')).toContainText(task);

		await expectNoViolations(page, label('service provider'));

		await page.getByRole('button', { name: 'Bearbeiten' }).click();
		const form = page.getByRole('dialog', { name: 'Dienstleister bearbeiten' });
		await form.getByLabel('Firma').fill('');
		await form.getByRole('button', { name: 'Speichern' }).click();

		await expect(form.getByText('Bitte eine Firma eingeben.')).toBeVisible();

		await expectNoViolations(page, label('form with an error'));

		await form.getByRole('button', { name: 'Abbrechen' }).click();

		await expect(page.getByRole('dialog', { name: 'Eingaben verwerfen?' })).toBeVisible();

		await expectNoViolations(page, label('question before closing'));
	}
});

test('the service providers fit a narrow screen with large text', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	test.skip(testInfo.project.name !== 'phone', 'phone only');

	// Invented words, too long to be in a dictionary.
	// cspell:disable
	const company = `Heizungsinstallationsmeisterbetriebsgesellschaft${testInfo.repeatEachIndex}${testInfo.retry}`;
	const trade = 'Trinkwasserleitungsinstandhaltungsarbeiten';
	// cspell:enable
	const id = await seedProvider(request, baseURL, {
		company,
		contacts: [{ email: `${'a'.repeat(50)}@example.org`, name: trade, phone: null, role: null }],
		phone: '+49 800 555010203040',
		trades: [trade],
	});
	await useNarrowLargeText(page);
	await page.goto('/projekte');

	await expect(providersEntry(page)).toBeVisible();

	await expectFitsNarrow(page, 'projects');

	await providersEntry(page).click();

	await expect(page.getByRole('link', { name: company })).toBeVisible();

	await expectFitsNarrow(page, 'service providers');

	await page.goto(`/dienstleister/${id}`);

	await expect(page.getByRole('heading', { level: 1, name: company })).toBeVisible();

	await expectFitsNarrow(page, 'service provider');

	await page.getByRole('button', { name: 'Bearbeiten' }).click();
	const form = page.getByRole('dialog', { name: 'Dienstleister bearbeiten' });

	await expect(form.getByRole('button', { name: 'Speichern' })).toBeInViewport();

	await expectFitsNarrow(page, 'form');
});
