// cspell:ignore filechooser Hausv
import type { Locator, Page } from '@playwright/test';
import { API_PATHS, rhythmDate } from '@wegweiser/shared';

import { expectNoViolations } from '#support/axe';
import { exampleEmail, expect, test } from '#support/fixtures';
import { tabTo } from '#support/keyboard';
import {
	maintenanceLink,
	openDateOf,
	openMaintenance,
	planEntry,
	seedDateFile,
	seedEntry,
	seedPast,
} from '#support/maintenance';
import { expectFitsNarrow, useNarrow } from '#support/narrow';
import { writeHeaders } from '#support/people';
import { member, region } from '#support/projects';

// Signed in as the first admin, who is on the Beirat too, except where a person of their own is set
// up. The overview is one list for all, so every test names its own entries. Names, places and files
// are invented.

const schemes = ['light', 'dark'] as const;
const QUARTER = { count: 3, unit: 'month' } as const;
const DAY_MS = 86_400_000;

/**
 * @param offset - Days from today.
 * @returns That day in Berlin as `yyyy-MM-dd`.
 */
function day(offset: number): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(
		Date.now() + offset * DAY_MS,
	);
}

/**
 * @param value - A day as `yyyy-MM-dd`.
 * @returns It as the app shows it in German.
 */
function shown(value: string): string {
	return value.split('-').toReversed().join('.');
}

/**
 * Moves the focus to a field with the keyboard and types a date whose day and month are the same:
 * their order in the field is the browser's.
 *
 * @param page - The page.
 * @param field - The date field.
 * @param value - The day as `yyyy-MM-dd`.
 */
async function typeDay(page: Page, field: Locator, value: string): Promise<void> {
	await tabTo(page, field);
	const [year = '', month = '', date = ''] = value.split('-');

	expect(month).toBe(date);

	await page.keyboard.type(`${date}${month}${year}`);

	await expect(field).toHaveValue(value);
}

/**
 * @param page - The page.
 * @param target - What is pressed with the keyboard.
 */
async function press(page: Page, target: Locator): Promise<void> {
	// The dialog sets its own focus as it opens, and what was there before it gets it back: going
	// forward reaches every control from both.
	await tabTo(page, target);
	await page.keyboard.press('Enter');
}

test('an entry is created, planned, announced, done with a report and taken back', async ({
	page,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const name = `Wartung Aufzug ${run}`;
	const due = day(60);
	const next = rhythmDate(due, QUARTER, 1);

	// From the sidebar, or on the phone through the projects page.
	await openMaintenance(page);
	await page.getByRole('button', { name: 'Eintrag anlegen' }).click();
	const form = page.getByRole('dialog', { name: 'Eintrag anlegen' });
	await form.getByLabel('Name', { exact: true }).fill(name);
	await form.getByLabel('Anlage oder Ort').fill(`Haus ${run}`);
	await form.getByLabel('Durchgeführt von').selectOption({ label: 'Hausverwaltung' });
	await form.getByLabel('Wiederholung').selectOption({ label: 'in Monaten' });
	await form.getByLabel('Alle wie viele?').fill('3');
	await form.getByLabel('Nächster Termin (fällig bis)').fill(due);
	await form.getByLabel('Es fällt etwas aus').check();

	await expect(form.getByLabel('Ein Bericht wird erwartet')).toBeChecked();
	await expect(form.getByLabel('Tage vorher ankündigen')).toHaveValue('7');

	await form.getByRole('button', { exact: true, name: 'Anlegen' }).click();

	await expect(page.getByText(`„${name}“ ist angelegt.`)).toBeVisible();

	await page
		.getByRole('list', { name: `Haus ${run}` })
		.getByRole('link', { name })
		.click();

	await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

	const open = region(page, 'Nächster Termin');

	await expect(open).toContainText(`fällig bis ${shown(due)}`);

	await page.locator('#open-appointment').click();
	const dialog = page.locator('#entry-dialog');
	await dialog.getByLabel('Tag').fill(day(40));
	await dialog.getByLabel('Uhrzeit (freiwillig)').fill('09:00');
	await dialog.getByRole('button', { name: 'Speichern' }).click();

	await expect(open).toContainText(`${shown(day(40))}, 09:00 Uhr`);

	await page.locator('#open-outage').click();
	await dialog.getByLabel('Beginn', { exact: true }).fill(day(40));
	await dialog.getByLabel('Was fällt aus?').fill('Der linke Aufzug');
	await dialog.getByRole('button', { name: 'Speichern' }).click();

	await expect(open).toContainText(`Ankündigen bis ${shown(day(33))}`);

	await page.locator('#open-announced').click();

	await expect(page.locator('#open-announced')).toBeChecked();
	await expect(open).toContainText(`Angekündigt am ${shown(day(0))}`);

	// The outage moves to another day: the tick belongs to the day that was announced.
	await page.locator('#open-outage').click();
	await dialog.getByLabel('Beginn', { exact: true }).fill(day(45));
	await dialog.getByRole('button', { name: 'Speichern' }).click();

	await expect(page.locator('#entry-notice')).toContainText('Bitte kündigt ihn neu an');
	await expect(page.locator('#open-announced')).not.toBeChecked();

	await page.locator('#open-done').click();
	await dialog.getByLabel('ohne Befund').check();
	await dialog.getByLabel('Notiz').fill('Seile geprüft');

	await expect(dialog.getByLabel('Nächster Termin (fällig bis)')).toHaveValue(next);

	await dialog.getByRole('button', { name: 'Als erledigt eintragen' }).click();

	await expect(page.locator('#entry-status')).toContainText('Als erledigt eingetragen.');
	await expect(open).toContainText(`fällig bis ${shown(next)}`);

	const log = region(page, 'Protokoll');
	const record = log.getByRole('article');

	await expect(record).toContainText('Erledigt laut HV');
	await expect(record).toContainText('Seile geprüft');

	const chooser = page.waitForEvent('filechooser');
	await record.getByRole('button', { name: 'Datei hinzufügen' }).click();
	const selection = await chooser;
	await selection.setFiles({
		buffer: Buffer.from('%PDF-1.4\n% invented example report\n'),
		mimeType: 'application/pdf',
		name: 'pruefbericht.pdf',
	});

	await expect(record.getByRole('link', { name: 'pruefbericht.pdf' })).toBeVisible();

	await record.getByRole('button', { name: 'Bericht gesehen' }).click();

	await expect(record.getByRole('button', { name: 'Bericht gesehen' })).toHaveCount(0);
	await expect(record).not.toContainText('Erledigt laut HV');
	await expect(record).toContainText('Bericht gesehen');

	// The wrong entry was ticked off: everything the closing made goes again.
	await record.getByRole('button', { name: 'Zurücknehmen' }).click();
	await page
		.getByRole('dialog', { name: 'Abschluss zurücknehmen?' })
		.getByRole('button', { name: 'Zurücknehmen' })
		.click();

	await expect(open).toContainText(`fällig bis ${shown(due)}`);
	await expect(log).toContainText('Noch ist nichts protokolliert.');
});

test('a date is moved, dropped, planned, corrected and reopened with the keyboard alone', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const name = `Tastenprüfung ${run}`;
	// A neighbor keeps the list filled, so the button stays in its place.
	await seedEntry(request, baseURL, {
		due: '2030-10-10',
		name: `Nachbar der Tastenprüfung ${run}`,
		place: `Keller ${run}`,
	});
	await page.goto('/projekte');

	await expect(page.getByRole('heading', { level: 1, name: 'Projekte' })).toBeVisible();

	await press(page, maintenanceLink(page));
	await press(page, page.getByRole('button', { name: 'Eintrag anlegen' }));
	const form = page.getByRole('dialog', { name: 'Eintrag anlegen' });

	await expect(form.getByLabel('Name', { exact: true })).toBeFocused();

	await page.keyboard.type(name);
	await tabTo(page, form.getByLabel('Anlage oder Ort'));
	await page.keyboard.type(`Keller ${run}`);
	// Typing the first letters chooses in a list: a provider is preset, and would need a company.
	const performer = form.getByLabel('Durchgeführt von');
	await tabTo(page, performer);
	await page.keyboard.type('Hausv');

	await expect(performer).toHaveValue('property_management');

	await typeDay(page, form.getByLabel('Nächster Termin (fällig bis)'), '2030-03-03');
	await tabTo(page, form.getByLabel('Es fällt etwas aus'));
	await page.keyboard.press('Space');
	await press(page, form.getByRole('button', { exact: true, name: 'Anlegen' }));

	await expect(page.getByText(`„${name}“ ist angelegt.`)).toBeVisible();

	await press(
		page,
		page.getByRole('list', { name: `Keller ${run}` }).getByRole('link', { exact: true, name }),
	);

	await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

	const dialog = page.locator('#entry-dialog');
	const open = region(page, 'Nächster Termin');
	const save = dialog.getByRole('button', { name: 'Speichern' });

	// Move.
	await press(page, page.locator('#open-due'));
	await typeDay(page, dialog.getByLabel('Neu fällig bis'), '2030-04-04');
	await press(page, save);

	await expect(open).toContainText('ursprünglich fällig bis 03.03.2030');
	await expect(page.locator('#open-due')).toBeFocused();

	// Drop, with a reason.
	await press(page, page.locator('#open-drop'));
	await tabTo(page, dialog.getByLabel('Warum entfällt er?'));
	await page.keyboard.type('Anlage wird umgebaut');
	await press(page, dialog.getByRole('button', { name: 'Termin entfällt' }));

	const log = region(page, 'Protokoll');

	await expect(log).toContainText('Anlage wird umgebaut');

	// An outage for the next date, and its announcement.
	await press(page, page.locator('#open-outage'));
	await typeDay(page, dialog.getByLabel('Beginn', { exact: true }), '2030-05-05');
	await tabTo(page, dialog.getByLabel('Was fällt aus?'));
	await page.keyboard.type('Die Tiefgarage');
	await press(page, save);

	await expect(open).toContainText('Die Tiefgarage');

	await tabTo(page, page.locator('#open-announced'));
	await page.keyboard.press('Space');

	await expect(page.locator('#open-announced')).toBeChecked();

	// Done, then corrected.
	await press(page, page.locator('#open-done'));
	await tabTo(page, dialog.getByLabel('ohne Befund'));
	await page.keyboard.press('Space');
	await press(page, dialog.getByRole('button', { name: 'Als erledigt eintragen' }));

	const record = log.getByRole('article').filter({ hasText: 'erledigt am' });

	await expect(record).toContainText('ohne Befund');

	await press(page, record.getByRole('button', { name: 'Korrigieren' }));
	await tabTo(page, dialog.getByLabel('Notiz'));
	await page.keyboard.type('Nachgetragen mit der Tastatur');
	await press(page, save);

	await expect(record).toContainText('Nachgetragen mit der Tastatur');

	// Reopen.
	await press(page, record.getByRole('button', { name: 'Zurücknehmen' }));
	const question = page.getByRole('dialog', { name: 'Abschluss zurücknehmen?' });
	await press(page, question.getByRole('button', { name: 'Zurücknehmen' }));

	await expect(page.locator('#entry-status')).toContainText('Der Termin ist wieder offen.');
	await expect(record).toHaveCount(0);
	await expect(log).toContainText('Anlage wird umgebaut');
});

test('HV and house staff find neither entry nor page nor answer nor file', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const name = `Verborgene Wartung ${run}`;
	const id = await seedEntry(request, baseURL, { due: day(60), name, place: `Dach ${run}` });
	const dateId = await seedPast(request, baseURL, { execution: { doneOn: day(-30) }, id });
	const fileName = `verborgen-${run}.txt`;
	const fileId = await seedDateFile(request, baseURL, { dateId, name: fileName });
	const { revision } = await openDateOf(request, id);
	const people = [
		{ role: 'property_management', tag: 'maintenance-hv', who: 'Max Muster' },
		{ role: 'house_staff', tag: 'maintenance-house', who: 'Otto Muster' },
	] as const;

	for (const { role, tag, who } of people) {
		// oxlint-disable-next-line eslint/no-await-in-loop -- one person after the other
		const { context, page } = await member({
			baseURL,
			browser,
			email: exampleEmail(testInfo, 'person.probe', tag),
			name: `${who} ${run}`,
			request,
			role,
		});
		// oxlint-disable-next-line eslint/no-await-in-loop -- one person after the other
		await page.goto('/projekte');

		// oxlint-disable-next-line eslint/no-await-in-loop -- one person after the other
		await expect(page.getByRole('heading', { level: 1, name: 'Projekte' })).toBeVisible();
		// oxlint-disable-next-line eslint/no-await-in-loop -- one person after the other
		await expect(page.getByRole('link', { name: 'Wartung' })).toHaveCount(0);

		for (const path of ['/wartung', `/wartung/${id}`]) {
			// oxlint-disable-next-line eslint/no-await-in-loop -- one page after the other
			await page.goto(path);

			// oxlint-disable-next-line eslint/no-await-in-loop -- one page after the other
			await expect(page).toHaveURL((url) => url.pathname === '/');
			// oxlint-disable-next-line eslint/no-await-in-loop -- one page after the other
			await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
			// oxlint-disable-next-line eslint/no-await-in-loop -- one page after the other
			await expect(page.getByText(name)).toHaveCount(0);
		}

		// oxlint-disable-next-line eslint/no-await-in-loop -- one person after the other
		await page.goto('/hilfe');

		// oxlint-disable-next-line eslint/no-await-in-loop -- one person after the other
		await expect(page.getByRole('link', { name: 'Projekte und Rechte' })).toBeVisible();
		// oxlint-disable-next-line eslint/no-await-in-loop -- one person after the other
		await expect(page.getByRole('link', { name: 'Wartungen anlegen' })).toHaveCount(0);

		const api = context.request;
		const headers = writeHeaders(baseURL);
		// oxlint-disable-next-line eslint/no-await-in-loop -- one person after the other
		const answers = await Promise.all([
			api.get(API_PATHS.maintenance),
			api.get(`${API_PATHS.maintenance}/${id}`),
			api.get(`${API_PATHS.maintenance}/files/${fileId}/file`),
			api.post(`${API_PATHS.maintenance}/${id}/end`, { data: { revision }, headers }),
		]);

		for (const answer of answers) {
			expect(answer.status()).toBe(403);

			// oxlint-disable-next-line eslint/no-await-in-loop -- one answer after the other
			const body = await answer.text();

			expect(body).not.toContain(run);
		}

		// oxlint-disable-next-line eslint/no-await-in-loop -- one person after the other
		await context.close();
	}
});

test('no axe violations on the maintenance in light and dark', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const name = `Sichtprüfung ${run}`;
	const place = `Technikraum ${run}`;
	const id = await seedEntry(request, baseURL, { due: day(-3), name, place });
	await planEntry(request, baseURL, {
		appointment: day(20),
		id,
		outage: { from: { date: day(20), time: null }, text: 'Warmwasser', until: null },
	});
	const dateId = await seedPast(request, baseURL, {
		execution: { doneOn: day(-100), participants: 'Pia Probe', result: 'defect' },
		id,
	});
	await seedDateFile(request, baseURL, { dateId, name: 'mangel.txt' });

	for (const colorScheme of schemes) {
		const label = (state: string): string => `${state} (${colorScheme})`;
		await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
		await page.goto('/wartung');

		await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);
		await expect(page.getByRole('list', { name: place })).toContainText(name);

		await expectNoViolations(page, label('maintenance'));

		await page.getByRole('button', { name: 'Eintrag anlegen' }).click();
		const form = page.getByRole('dialog', { name: 'Eintrag anlegen' });
		await form.getByRole('button', { exact: true, name: 'Anlegen' }).click();

		await expect(form.getByText('Bitte einen Namen eingeben.')).toBeVisible();

		await expectNoViolations(page, label('form with errors'));

		await page.goto(`/wartung/${id}`);

		await expect(region(page, 'Protokoll')).toContainText('mangel.txt');

		await expectNoViolations(page, label('entry'));

		const dialog = page.locator('#entry-dialog');
		for (const opener of ['#open-done', '#open-outage']) {
			await page.locator(opener).click();

			await expect(dialog).toBeVisible();

			await expectNoViolations(page, label(opener));
			await dialog.getByRole('button', { name: 'Abbrechen' }).click();

			await expect(dialog).toHaveCount(0);
		}
	}
});

test('the maintenance fits a narrow screen', async ({ baseURL, page, request }, testInfo) => {
	test.skip(testInfo.project.name !== 'phone', 'phone only');

	// Invented words, too long to be in a dictionary.
	// cspell:disable
	const name = `Brandmeldeanlagenwartungsgesellschaftsprüfung${testInfo.repeatEachIndex}${testInfo.retry}`;
	const place = `Tiefgaragenentlüftungsanlagenraum${testInfo.repeatEachIndex}${testInfo.retry}`;
	// cspell:enable
	const id = await seedEntry(request, baseURL, { due: day(10), name, place });
	await seedPast(request, baseURL, { execution: { doneOn: day(-100), note: name }, id });
	await useNarrow(page);
	await page.goto('/projekte');

	await expectFitsNarrow(page, 'projects');

	await maintenanceLink(page).click();

	await expect(page.getByRole('list', { name: place })).toContainText(name);

	await expectFitsNarrow(page, 'maintenance');

	await page.goto(`/wartung/${id}`);

	await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

	await expectFitsNarrow(page, 'entry');

	await page.locator('#open-done').click();

	await expect(page.locator('#entry-dialog-submit')).toBeInViewport();

	await expectFitsNarrow(page, 'close dialog');
});
