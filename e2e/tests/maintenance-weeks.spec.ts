// cspell:ignore filechooser Hausp
import type { Locator } from '@playwright/test';
import { addDays, API_PATHS, isoWeekOf, weekStartOf } from '@wegweiser/shared';

import { expectNoViolations } from '#support/axe';
import { day } from '#support/days';
import { exampleEmail, expect, newPersonContext, test } from '#support/fixtures';
import { press, tabTo, typeDay } from '#support/keyboard';
import {
	entryDetail,
	seedConfirmed,
	seedDropped,
	seedEntry,
	seedWeekly,
} from '#support/maintenance';
import { expectFitsNarrow, useNarrow } from '#support/narrow';
import { invitePerson, setUpByApi, writeHeaders } from '#support/people';
import { member, region } from '#support/projects';
import { runMorningJob } from '#support/stack';

// Signed in as the first admin, who is on the Beirat too, except where a person of their own is set
// up. A week is missing from the 10th of the month after its Sunday on, at the latest 46 days after
// its Monday, so the tests start well before that.

const schemes = ['light', 'dark'] as const;
const DAYS_PER_WEEK = 7;
/** The first four weeks of an entry that begins then are missing on every day. */
const TEN_WEEKS_AGO = -70;

/**
 * @param first - A day in the first week.
 * @returns The Mondays of the first four weeks.
 */
function firstWeeks(first: string): [string, string, string, string] {
	const start = weekStartOf(first);
	return [
		start,
		addDays(start, DAYS_PER_WEEK),
		addDays(start, 2 * DAYS_PER_WEEK),
		addDays(start, 3 * DAYS_PER_WEEK),
	];
}

/**
 * A day to type with the keyboard (`typeDay`): its day and month are the same. At least 17 weeks
 * ago, so the entry is among the first on the start page, and its first four weeks are in one year
 * of the page.
 *
 * @returns The day as `yyyy-MM-dd`.
 */
function typedFirstDay(): string {
	for (let offset = -120; ; offset -= 1) {
		const candidate = day(offset);
		const [first, ...others] = firstWeeks(candidate);
		const [, month, date] = candidate.split('-');
		if (month === date && others.every((week) => isoWeekOf(week).year === isoWeekOf(first).year))
			return candidate;
	}
}

test('weeks are confirmed with a photo, dropped and taken back with the keyboard alone', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const name = `Wochenkontrolle ${run}`;
	const firstDay = typedFirstDay();
	const [first, second, third, fourth] = firstWeeks(firstDay);
	// A neighbor keeps the list filled, so the button stays in its place.
	await seedEntry(request, baseURL, {
		due: '2030-10-10',
		name: `Nachbar der Wochenkontrolle ${run}`,
		place: `Flur ${run}`,
	});
	await page.goto('/wartung');
	await press(page, page.getByRole('button', { name: 'Eintrag anlegen' }));
	const form = page.getByRole('dialog', { name: 'Eintrag anlegen' });

	await expect(form.getByLabel('Name', { exact: true })).toBeFocused();

	await page.keyboard.type(name);
	await tabTo(page, form.getByLabel('Anlage oder Ort'));
	await page.keyboard.type(`Flur ${run}`);
	// Typing the first letters chooses in a list.
	await tabTo(page, form.getByLabel('Durchgeführt von'));
	await page.keyboard.type('Hausp');
	await tabTo(page, form.getByLabel('Wiederholung'));
	await page.keyboard.type('jede');

	// Weeks have no report and no outage.
	await expect(form.getByLabel('Ein Bericht wird erwartet')).toHaveCount(0);

	await typeDay(page, form.getByLabel('Erste Woche'), firstDay);
	await press(page, form.getByRole('button', { exact: true, name: 'Anlegen' }));

	await expect(page.getByText(`„${name}“ ist angelegt.`)).toBeVisible();

	await press(
		page,
		page.getByRole('list', { name: `Flur ${run}` }).getByRole('link', { exact: true, name }),
	);

	await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

	const weeks = region(page, 'Wochen');
	const year = String(isoWeekOf(first).year);
	const years = weeks.getByLabel('Jahr');
	await tabTo(page, years);
	await page.keyboard.type(year);

	await expect(years).toHaveValue(year);

	const choose = async (week: string): Promise<void> => {
		await tabTo(page, page.locator(`#week-${week}`));
		await page.keyboard.press('Space');

		await expect(page.locator(`#week-${week}`)).toBeChecked();
	};
	const cell = (week: string): Locator =>
		weeks.getByRole('listitem').filter({ has: page.locator(`#week-${week}`) });
	const dialog = page.locator('#entry-dialog');

	await expect(cell(first)).toContainText('fehlt');

	// Two weeks at once, one with a defect, and the photo of the signed list.
	await choose(first);
	await choose(second);
	await press(page, page.locator('#weeks-confirm'));
	await tabTo(page, page.locator(`#week-defect-${second}`));
	await page.keyboard.press('Space');
	await tabTo(page, page.locator(`#week-note-${second}`));
	await page.keyboard.type('Licht flackert');
	const chooser = page.waitForEvent('filechooser');
	await press(page, dialog.getByRole('button', { name: 'Foto auswählen' }));
	const selection = await chooser;
	await selection.setFiles({
		buffer: Buffer.from('invented example photo\n'),
		mimeType: 'image/png',
		name: 'liste.png',
	});

	await expect(dialog.getByText('liste.png')).toBeVisible();

	await press(page, dialog.getByRole('button', { name: 'Bestätigen' }));

	await expect(page.locator('#entry-status')).toContainText('Die Bestätigung ist gespeichert.');
	await expect(cell(first)).toContainText('bestätigt');
	await expect(cell(second)).toContainText('mit Mangel');

	const confirmation = weeks.getByRole('article');

	await expect(confirmation).toContainText('Licht flackert');
	await expect(confirmation.getByRole('link', { name: 'liste.png' })).toBeVisible();

	// Drop, with a reason.
	await choose(third);
	await press(page, page.locator('#weeks-drop'));
	await tabTo(page, dialog.getByLabel('Warum entfällt die Kontrolle?'));
	await page.keyboard.type('Flur gesperrt');
	await press(page, dialog.getByRole('button', { name: 'Entfällt' }));

	await expect(cell(third)).toContainText('entfallen');
	await expect(page.locator('#weeks-dropped')).toContainText('Flur gesperrt');

	// Take one of the two back: the photo stays with the other.
	await choose(first);
	await press(page, page.locator('#weeks-reset'));
	const question = page.getByRole('dialog', { name: 'Wochen zurücknehmen?' });
	await press(page, question.getByRole('button', { name: 'Zurücknehmen' }));

	await expect(cell(first)).toContainText('fehlt');
	await expect(cell(second)).toContainText('mit Mangel');
	await expect(confirmation.getByRole('link', { name: 'liste.png' })).toBeVisible();

	// Both lists of what needs someone name the missing weeks; the second and the third are entered.
	const missing = `KW ${String(isoWeekOf(first).week)}, ${String(isoWeekOf(fourth).week)}`;
	await page.goto('/wartung');
	const line = page
		.getByRole('list', { name: 'Zu tun' })
		.getByRole('listitem')
		.filter({ hasText: name });

	await expect(line).toContainText('Fehlt');
	await expect(line).toContainText(missing);

	await page.goto('/');
	const onStart = page
		.getByRole('list', { exact: true, name: 'Wartung' })
		.getByRole('listitem')
		.filter({ hasText: name });

	await expect(onStart).toContainText('Fehlt');
	await expect(onStart).toContainText(missing);

	await press(page, onStart.getByRole('link', { name }));

	await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
});

test('HV finds neither the card nor the weeks', async ({ baseURL, browser, request }, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const name = `Verborgene Wochen ${run}`;
	const due = day(TEN_WEEKS_AGO);
	const id = await seedWeekly(request, baseURL, { due, name, place: `Dach ${run}` });
	const [week] = firstWeeks(due);
	const { revision } = await entryDetail(request, id);
	const { context, page } = await member({
		baseURL,
		browser,
		email: exampleEmail(testInfo, 'max.muster', 'weeks-hv'),
		name: `Max Muster ${run}`,
		request,
		role: 'property_management',
	});
	const asked: string[] = [];
	page.on('request', (sent) => asked.push(new URL(sent.url()).pathname));
	await page.goto('/');

	await expect(page.getByRole('heading', { name: 'Meine nächsten Aufgaben' })).toBeVisible();

	await page.waitForLoadState('networkidle');

	await expect(page.getByRole('heading', { exact: true, name: 'Wartung' })).toHaveCount(0);
	await expect(page.getByText(name)).toHaveCount(0);

	expect(asked.filter((path) => path.startsWith(API_PATHS.maintenance))).toStrictEqual([]);

	const api = context.request;
	const headers = writeHeaders(baseURL);
	const weeks = `${API_PATHS.maintenance}/${id}/weeks`;
	const answers = await Promise.all([
		api.get(API_PATHS.maintenance),
		api.get(`${API_PATHS.maintenance}/${id}`),
		api.post(`${weeks}/confirm`, {
			data: { revision, weeks: [{ note: null, result: 'no_findings', week }] },
			headers,
		}),
		api.post(`${weeks}/drop`, { data: { reason: 'Probe', revision, weeks: [week] }, headers }),
		api.post(`${weeks}/reset`, { data: { revision, weeks: [week] }, headers }),
	]);

	expect(answers.map((answer) => answer.status())).toStrictEqual([403, 403, 403, 403, 403]);

	const bodies = await Promise.all(answers.map(async (answer) => answer.text()));

	expect(bodies.join('\n')).not.toContain(run);

	await context.close();
});

test('the job of the morning reminds of an overdue entry by mail', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	// The job takes the reminders of all entries, so only one test may run it.
	test.skip(testInfo.project.name !== 'desktop', 'once per stack');

	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const email = exampleEmail(testInfo, 'pia.probe', 'reminder');
	const link = await invitePerson(request, baseURL, {
		email,
		name: `Pia Probe ${run}`,
		roles: ['board'],
	});
	const context = await newPersonContext(browser);
	await setUpByApi(context.request, {
		baseURL,
		link,
		password: 'Beispiel-Passwort-1c',
	});
	await context.close();
	const name = `Überfällige Wartung ${run}`;
	const id = await seedEntry(request, baseURL, { due: day(-3), name, place: `Hof ${run}` });

	const mails = await runMorningJob();
	const mail = mails.find(({ text, to }) => text.includes(name) && to === email);

	expect(mail?.text).toContain(`„${name}“ ist überfällig.`);
	expect(mail?.text).toContain(`/wartung/${id}`);
});

test('no axe violations on the weekly checks in light and dark', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const name = `Wochen im Blick ${run}`;
	const due = day(TEN_WEEKS_AGO);
	const [first, second, third, fourth] = firstWeeks(due);
	const id = await seedWeekly(request, baseURL, { due, name, place: `Waschküche ${run}` });
	await seedConfirmed(request, baseURL, {
		id,
		weeks: [
			{ note: null, result: 'no_findings', week: first },
			{ note: 'Schlauch undicht', result: 'defect', week: second },
		],
	});
	await seedDropped(request, baseURL, { id, reason: 'Raum gesperrt', weeks: [third] });

	for (const colorScheme of schemes) {
		const label = (state: string): string => `${state} (${colorScheme})`;
		await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
		await page.goto('/');

		await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);
		await expect(
			page.getByRole('list', { exact: true, name: 'Wartung' }).getByRole('listitem').first(),
		).toBeVisible();

		await expectNoViolations(page, label('start page'));

		await page.goto('/wartung');

		await expect(page.getByRole('list', { name: 'Wöchentlich' })).toContainText(name);

		await expectNoViolations(page, label('maintenance'));

		await page.getByRole('button', { name: 'Eintrag anlegen' }).click();
		const form = page.getByRole('dialog', { name: 'Eintrag anlegen' });
		await form.getByLabel('Wiederholung').selectOption({ label: 'jede Woche' });

		await expect(form.getByLabel('Erste Woche')).toBeVisible();

		await expectNoViolations(page, label('form'));

		await page.goto(`/wartung/${id}`);
		const weeks = region(page, 'Wochen');
		await weeks.getByLabel('Jahr').selectOption(String(isoWeekOf(fourth).year));

		await expect(page.locator(`#week-${fourth}`)).toBeVisible();

		await expectNoViolations(page, label('entry'));

		const dialog = page.locator('#entry-dialog');
		await page.locator(`#week-${fourth}`).check();
		await page.locator('#weeks-confirm').click();
		await dialog.getByLabel('Mangel festgestellt').check();
		await dialog.getByRole('button', { name: 'Bestätigen' }).click();

		await expect(dialog.getByText('Bitte den Mangel beschreiben')).toBeVisible();

		await expectNoViolations(page, label('confirm with an error'));

		await dialog.getByRole('button', { name: 'Abbrechen' }).click();
		await page.getByRole('button', { name: 'Verwerfen' }).click();

		await expect(dialog).toHaveCount(0);

		await page.locator('#weeks-drop').click();
		await dialog.getByRole('button', { name: 'Entfällt' }).click();

		await expect(dialog.locator('#drop-weeks-reason-error')).toBeVisible();

		await expectNoViolations(page, label('drop with an error'));
	}
});

test('the weekly checks fit a narrow screen', async ({ baseURL, page, request }, testInfo) => {
	test.skip(testInfo.project.name !== 'phone', 'phone only');

	// Invented words, too long to be in a dictionary.
	// cspell:disable
	const name = `Notbeleuchtungssichtkontrollgangsliste${testInfo.repeatEachIndex}${testInfo.retry}`;
	const place = `Treppenhausbeleuchtungsanlagenraum${testInfo.repeatEachIndex}${testInfo.retry}`;
	// cspell:enable
	const due = day(TEN_WEEKS_AGO);
	const [first, second] = firstWeeks(due);
	const id = await seedWeekly(request, baseURL, { due, name, place });
	await seedConfirmed(request, baseURL, {
		id,
		weeks: [{ note: name, result: 'defect', week: first }],
	});
	await useNarrow(page);
	await page.goto('/');

	await expect(
		page.getByRole('list', { exact: true, name: 'Wartung' }).getByRole('listitem').first(),
	).toBeVisible();

	await expectFitsNarrow(page, 'start page');

	await page.goto('/wartung');

	await expect(page.getByRole('list', { name: 'Wöchentlich' })).toContainText(name);

	await expectFitsNarrow(page, 'maintenance');

	await page.goto(`/wartung/${id}`);
	const weeks = region(page, 'Wochen');
	await weeks.getByLabel('Jahr').selectOption(String(isoWeekOf(first).year));

	await expect(weeks.getByRole('article')).toContainText(name);

	await expectFitsNarrow(page, 'entry');

	await weeks.getByLabel('Jahr').selectOption(String(isoWeekOf(second).year));
	await page.locator(`#week-${second}`).check();
	await page.locator('#weeks-confirm').click();

	await expect(page.locator('#entry-dialog-submit')).toBeInViewport();

	await expectFitsNarrow(page, 'confirm dialog');
});
