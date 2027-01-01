import { setTimeout } from 'node:timers/promises';

import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { API_PATHS, projectDetailSchema, taskDetailSchema } from '@wegweiser/shared';

import { expectNoViolations } from '#support/axe';
import {
	type Filled,
	letIn,
	seedField,
	seedFilled,
	seedOption,
	seedValue,
	sendValue,
} from '#support/fields';
import { exampleEmail, expect, test } from '#support/fixtures';
import { tabTo } from '#support/keyboard';
import { expectFitsNarrow, useNarrow } from '#support/narrow';
import { writeHeaders } from '#support/people';
import { member, region, seedProject, seedSubtask, seedTask } from '#support/projects';
import { changeProvider, listProviders, seedProvider } from '#support/providers';

// Signed in as the first admin, who is on the Beirat too, except where a person of their own is set
// up. Every test makes its own project, companies and people, with names no other spec uses: all specs
// share one database. All of them are invented.

const schemes = ['light', 'dark'] as const;
/** How often two changes race, each time the second one a millisecond later. */
const ROUNDS = 15;
/** Every type as the settings call it, with the name its field gets here. */
const TYPES = [
	['Angebotsnummer', 'Text'],
	['Fläche in m²', 'Zahl'],
	['Kosten', 'Betrag'],
	['Abnahme', 'Datum'],
	['Stand', 'Auswahl'],
	['Ansprechperson', 'Person'],
	['Firma', 'Dienstleister'],
] as const;

/**
 * Opens the settings of a project.
 *
 * @param page - The page of someone who manages it.
 * @param projectId - The project.
 * @returns The card with its fields.
 */
async function openFields(page: Page, projectId: string): Promise<Locator> {
	await page.goto(`/projekte/${projectId}/einstellungen`);
	const card = region(page, 'Eigene Felder');

	await expect(card.getByRole('button', { name: 'Feld hinzufügen' })).toBeVisible();

	return card;
}

/** What the list of a project is sorted and filtered by, all in one section. */
interface Listed extends Filled {
	/** The sub-task's company. */
	readonly company: string;
	/** Only this one is without a value. */
	readonly empty: string;
	/** The smaller area, and no company of its own. */
	readonly small: string;
	readonly subtask: string;
}

/**
 * Creates a project with three tasks: one with a value in every field, one with a small area and a
 * sub-task with a company and an amount, and one without any value.
 *
 * @param request - The API client of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @param names - The names of the project and the full task, and the run that ends all names.
 * @returns The ids, and the names of the rest.
 */
async function seedListed(
	request: APIRequestContext,
	baseURL: string | undefined,
	names: { readonly project: string; readonly run: string; readonly task: string },
): Promise<Listed> {
	const { project, run, task } = names;
	const filled = await seedFilled(request, baseURL, {
		company: `Beispiel Pflasterbau ${run}`,
		names: { project, task },
	});
	const { fields, projectId, sectionId } = filled;
	const company = `Beispiel Tiefbau ${run}`;
	const empty = `Hecke umsetzen ${run}`;
	const small = `Rinne setzen ${run}`;
	const subtask = `Gully anschließen ${run}`;
	const taskId = await seedTask(request, baseURL, { name: small, projectId, sectionId });
	await seedTask(request, baseURL, { name: empty, projectId, sectionId });
	const child = await seedSubtask(request, baseURL, { name: subtask, parentId: taskId, projectId });
	const value = await seedProvider(request, baseURL, { company });
	await seedValue(request, baseURL, {
		fieldId: fields.number,
		request: { type: 'number', value: '90' },
		taskId,
	});
	await seedValue(request, baseURL, {
		fieldId: fields.provider,
		request: { type: 'provider', value },
		taskId: child,
	});
	await seedValue(request, baseURL, {
		fieldId: fields.amount,
		request: { type: 'amount', value: 815_239 },
		taskId: child,
	});
	return { ...filled, company, empty, small, subtask };
}

// `exact`, as the buttons of the active filters have the word in their names too.
const filterButton = (page: Page): Locator =>
	page.getByRole('button', { exact: true, name: 'Filter' });
const filterForm = (page: Page): Locator => page.getByRole('form', { name: 'Filter' });
const activeFilters = (page: Page): Locator => page.getByRole('group', { name: 'Aktive Filter' });
// The tasks of the list or the board, in their order.
const shownTasks = (page: Page): Locator => page.locator('[data-task]');
// By the cells: on a narrow screen they are lines with a label, and there is no head.
const columnCells = (page: Page, name: string): Locator => page.locator(`td[data-label="${name}"]`);

/**
 * Opens the form and chooses the field.
 *
 * @param page - The page of a project.
 * @param field - The name of the field.
 * @returns The form.
 */
async function openFilter(page: Page, field: string): Promise<Locator> {
	await filterButton(page).click();
	const form = filterForm(page);
	await form.getByLabel('Feld', { exact: true }).selectOption({ label: field });
	return form;
}

test('a manager sets up fields of every type, and a board member fills them in', async ({
	baseURL,
	browser,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Dach abdichten ${run}`;
	const company = `Beispiel Dachbau ${run}`;
	const boardName = `Eva Probe ${run}`;
	const { projectId, taskId } = await seedProject(request, baseURL, {
		project: `Dachausbau ${run}`,
		task,
	});
	await seedProvider(request, baseURL, { company, phone: '+49 800 5550171' });
	const board = await member({
		baseURL,
		browser,
		email: exampleEmail(testInfo, 'eva.probe', 'fields'),
		name: boardName,
		request,
		role: 'board',
	});

	const card = await openFields(page, projectId);

	await expect(card.getByText('Noch gibt es keine eigenen Felder.')).toBeVisible();

	for (const [name, type] of TYPES) {
		await card.getByLabel('Name des Feldes', { exact: true }).fill(name);
		await card.getByLabel('Typ', { exact: true }).selectOption({ label: type });
		await card.getByRole('button', { name: 'Feld hinzufügen' }).click();

		await expect(card.getByText(`Das Feld „${name}“ ist angelegt.`)).toBeVisible();
		await expect(card.getByLabel(`Name des Feldes ${name}`)).toBeVisible();
	}
	const options = card.getByRole('group', { name: 'Optionen von „Stand“' });
	for (const option of ['Angefragt', 'Beauftragt']) {
		await options.getByLabel('Neue Option für „Stand“').fill(option);
		await options.getByRole('button', { name: 'Option hinzufügen' }).click();

		await expect(options.getByLabel(`Name der Option ${option}`)).toBeVisible();
	}

	const { page: boardPage } = board;
	await boardPage.goto(`/aufgaben/${taskId}`);
	const panel = region(boardPage, task);
	const written = [
		['Angebotsnummer', 'A-2027-14', 'A-2027-14'],
		['Fläche in m²', '1234,50', '1.234,5'],
		['Kosten (€)', '4711,47 €', '4.711,47'],
		['Abnahme', '2027-03-15', '2027-03-15'],
	] as const;
	for (const [label, typed, shown] of written) {
		const field = panel.getByLabel(label, { exact: true });
		await field.fill(typed);
		await field.press('Enter');

		await expect(field).toHaveValue(shown);
	}
	const chosen = [
		['Stand', 'Beauftragt'],
		['Ansprechperson', boardName],
		['Firma', company],
	] as const;
	for (const [label, option] of chosen) {
		await panel.getByLabel(label, { exact: true }).selectOption({ label: option });

		await expect(panel.getByText(`hat das Feld ${label} geändert.`)).toBeVisible();
	}

	// The history names the field, and only for an amount what it was.
	await expect(
		panel.getByText(/hat das Feld Kosten von leer auf 4\.711,47\s€ geändert\./u),
	).toBeVisible();
	await expect(panel.getByText('hat das Feld Angebotsnummer geändert.')).toBeVisible();

	// A number that is not clear stays with its reason and is not saved.
	const cost = panel.getByLabel('Kosten (€)', { exact: true });
	await cost.fill('12.5');
	await cost.press('Enter');

	await expect(panel.getByRole('alert')).toContainText('Bitte einen Betrag eingeben');
	await expect(cost).toHaveValue('12.5');

	await boardPage.reload();

	for (const [label, , shown] of written) {
		await expect(panel.getByLabel(label, { exact: true })).toHaveValue(shown);
	}
	for (const [label, option] of chosen) {
		await expect(panel.getByLabel(label, { exact: true }).locator('option:checked')).toHaveText(
			option,
		);
	}

	await expect(panel.getByRole('link', { name: '+49 800 5550171' })).toBeVisible();

	// A copy takes the fields along, without the date and the amount.
	await panel.getByRole('button', { name: 'Duplizieren' }).click();
	await boardPage
		.getByRole('dialog', { name: `„${task}“ duplizieren` })
		.getByRole('button', { name: 'Duplizieren' })
		.click();

	await expect(boardPage.getByText(`„${task}“ ist kopiert.`)).toBeVisible();
	await expect(boardPage).not.toHaveURL(new RegExp(taskId, 'u'));
	await expect(panel.getByLabel('Angebotsnummer')).toHaveValue('A-2027-14');
	await expect(panel.getByLabel('Fläche in m²')).toHaveValue('1.234,5');

	for (const [label, option] of chosen) {
		await expect(panel.getByLabel(label, { exact: true }).locator('option:checked')).toHaveText(
			option,
		);
	}

	await expect(cost).toHaveValue('');
	await expect(panel.getByLabel('Abnahme')).toHaveValue('');

	await board.context.close();
});

test('a field in use is deleted with the number of its tasks', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Putz ausbessern ${run}`;
	const { fields, projectId, sectionId, taskId } = await seedFilled(request, baseURL, {
		company: `Beispiel Putz ${run}`,
		names: { project: `Hauswand ${run}`, task },
	});
	const card = await openFields(page, projectId);
	await card.getByRole('button', { name: 'Löschen: Feld Kosten' }).click();
	const dialog = page.getByRole('dialog', { name: 'Feld „Kosten“ löschen?' });

	await expect(dialog).toContainText('Das Feld ist in 1 Aufgabe ausgefüllt.');

	// Meanwhile someone fills it in on another task: the number is wrong, and nothing goes away.
	const other = await seedTask(request, baseURL, {
		name: `Gerüst stellen ${run}`,
		projectId,
		sectionId,
	});
	await seedValue(request, baseURL, {
		fieldId: fields.amount,
		request: { type: 'amount', value: 100 },
		taskId: other,
	});
	await dialog.getByRole('button', { name: 'Löschen' }).click();

	await expect(dialog.getByRole('alert')).toContainText('Nicht gelöscht');
	await expect(dialog).toContainText('Das Feld ist in 2 Aufgaben ausgefüllt.');

	await dialog.getByRole('button', { name: 'Löschen' }).click();

	await expect(dialog).toHaveCount(0);
	await expect(card.getByText('Das Feld „Kosten“ ist gelöscht.')).toBeVisible();
	await expect(card.getByLabel('Name des Feldes Kosten')).toHaveCount(0);

	// An option that is chosen leaves the field empty.
	await card.getByRole('button', { name: 'Löschen: Option Beauftragt von Stand' }).click();
	const asking = page.getByRole('dialog', { name: 'Option „Beauftragt“ von „Stand“ löschen?' });

	await expect(asking).toContainText('Die Option ist in 1 Aufgabe gewählt.');

	await asking.getByRole('button', { name: 'Löschen' }).click();

	await expect(asking).toHaveCount(0);

	await page.goto(`/aufgaben/${taskId}`);
	const panel = region(page, task);

	await expect(panel.getByLabel('Stand').locator('option:checked')).toHaveText('Keine Angabe');
	await expect(panel.getByLabel('Kosten (€)')).toHaveCount(0);
	// The amount that went with the field stays in the history.
	await expect(
		panel.getByText(/hat ein gelöschtes Feld von 4\.711,47\s€ auf leer geändert\./u),
	).toBeVisible();
});

test('house staff who may edit learn neither of amounts nor of contact details', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Pumpe tauschen ${run}`;
	const company = `Beispiel Pumpen ${run}`;
	const { fields, projectId, providerId, taskId } = await seedFilled(request, baseURL, {
		company,
		names: { project: `Heizungskeller ${run}`, task },
	});
	// So that there is an old and a new amount to find.
	await seedValue(request, baseURL, {
		fieldId: fields.amount,
		request: { type: 'amount', value: 815_239 },
		taskId,
	});
	const { context, page } = await member({
		baseURL,
		browser,
		email: exampleEmail(testInfo, 'peter.muster', 'fields'),
		name: `Peter Muster ${run}`,
		request,
		role: 'house_staff',
	});
	const api = context.request;
	await letIn(request, baseURL, { level: 'write', person: api, projectId });
	/** As the API writes them: the amount field, both amounts, phone and e-mail of the company. */
	const secrets = ['Kosten', fields.amount, '471147', '815239', '5550177', 'info@example.org'];
	const onPage = [...secrets, '4.711,47', '8.152,39'];
	const taskPath = `${API_PATHS.tasks}/${taskId}`;
	const providerPath = `${API_PATHS.providers}/${providerId}`;
	// Someone from the Beirat gets all of it at the same addresses.
	const known = [await request.get(taskPath), await request.get(providerPath)];
	const told = await Promise.all(known.map(async (answer) => answer.text()));

	expect(secrets.filter((secret) => !told.join('\n').includes(secret))).toStrictEqual([]);

	const asked: string[] = [];
	page.on('request', (sent) => {
		asked.push(new URL(sent.url()).pathname);
	});
	await page.goto(`/aufgaben/${taskId}`);
	const panel = region(page, task);

	await expect(panel.getByLabel('Firma').locator('option:checked')).toHaveText(company);
	await expect(panel.getByRole('link', { name: 'Zum Dienstleister' })).toHaveCount(0);
	await expect(panel.getByLabel('Kosten')).toHaveCount(0);

	const number = panel.getByLabel('Angebotsnummer');
	await number.fill('A-2027-15');
	await number.press('Enter');

	await expect(panel.getByText('hat das Feld Angebotsnummer geändert.')).toHaveCount(2);

	await page.waitForLoadState('networkidle');
	// The source of the page does not hold what stands in its controls.
	const values = await page
		.locator('input, select, textarea')
		.evaluateAll((controls: HTMLInputElement[]) => controls.map(({ value }) => value));

	expect(values).toContain('A-2027-15');

	const shown = [await page.content(), ...values].join('\n');

	expect(onPage.filter((secret) => shown.includes(secret))).toStrictEqual([]);
	expect(asked.filter((path) => path.startsWith(API_PATHS.providers))).toStrictEqual([]);

	const headers = writeHeaders(baseURL);
	const detail = await api.get(taskPath);

	expect(detail.status()).toBe(200);

	const body = taskDetailSchema.parse(await detail.json());

	expect(body.fields.map(({ type }) => type)).toStrictEqual([
		'text',
		'number',
		'date',
		'choice',
		'person',
		'provider',
	]);
	expect(body.amountHistory).toStrictEqual([]);

	const names = await api.get(`${API_PATHS.projects}/${projectId}/provider-names`);

	expect(names.status()).toBe(200);
	expect(await names.text()).toContain(company);

	const refused = [
		await api.get(`${API_PATHS.projects}/${projectId}/fields`),
		await api.get(API_PATHS.providers),
		await api.get(providerPath),
		await api.get(`${providerPath}/tasks`),
		await api.get(API_PATHS.auditPeople),
		await api.delete(`${API_PATHS.fields}/${fields.amount}`, { data: { used: 1 }, headers }),
	];

	expect(refused.map((answer) => answer.status())).toStrictEqual(refused.map(() => 403));

	// The amount field answers like one that does not exist, whatever is sent.
	const value = { type: 'amount', value: 1 } as const;
	const hidden = await sendValue(api, baseURL, { fieldId: fields.amount, request: value, taskId });
	const unknown = await sendValue(api, baseURL, { fieldId: taskId, request: value, taskId });

	expect(hidden.status()).toBe(404);
	expect(unknown.status()).toBe(404);
	expect(await hidden.text()).toBe(await unknown.text());

	const answers = [
		detail,
		names,
		hidden,
		...refused,
		await api.get(`${API_PATHS.projects}/${projectId}`),
		await api.get(API_PATHS.projects),
		await api.get(API_PATHS.myTasks),
	];
	const texts = await Promise.all(answers.map(async (answer) => answer.text()));

	expect(secrets.filter((secret) => texts.join('\n').includes(secret))).toStrictEqual([]);

	await context.close();
});

test('columns and sort stay after a reload, filters do not', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Pflaster heben ${run}`;
	const listed = await seedListed(request, baseURL, { project: `Hofpflaster ${run}`, run, task });
	const { company, empty, small, subtask } = listed;
	await page.goto(`/projekte/${listed.projectId}`);

	// Until the person chooses, the first two fields are columns.
	await expect(shownTasks(page)).toContainText([task, small, empty]);
	await expect(columnCells(page, 'Angebotsnummer')).toHaveText(['A-2027-14', /.+/u, /.+/u]);
	await expect(columnCells(page, 'Firma')).toHaveCount(0);

	await page.getByRole('button', { exact: true, name: 'Spalten' }).click();
	const columns = page.getByRole('group', { exact: true, name: 'Spalten' });
	await columns.getByLabel('Angebotsnummer').uncheck();
	await columns.getByLabel('Firma').check();
	await page.reload();

	await expect(columnCells(page, 'Firma')).toContainText([
		'Beispiel Pflasterbau',
		'Keine Angabe',
		'Keine Angabe',
	]);
	await expect(columnCells(page, 'Angebotsnummer')).toHaveCount(0);

	// The task without a value comes last in both directions.
	const sort = page.getByLabel('Sortieren nach');
	await sort.selectOption({ label: 'Fläche in m²' });

	await expect(shownTasks(page)).toContainText([small, task, empty]);

	await page.getByRole('button', { name: 'Sortierrichtung: Aufsteigend' }).click();

	await expect(shownTasks(page)).toContainText([task, small, empty]);

	const form = await openFilter(page, 'Firma');
	await form.getByLabel(company).check();
	await form.getByRole('button', { name: 'Anwenden' }).click();

	// Only a sub-task has this company: its task shows, and names it.
	await expect(shownTasks(page)).toContainText([small]);
	await expect(activeFilters(page).getByText(`Firma: ${company}`)).toBeVisible();
	await expect(page.getByText('1 Aufgabe wird angezeigt.')).toBeVisible();

	await page.getByRole('tab', { name: 'Board' }).click();

	await expect(shownTasks(page)).toContainText([small]);

	await page.getByRole('tab', { name: 'Liste' }).click();
	await shownTasks(page).getByRole('link', { name: subtask }).click();
	const panel = region(page, subtask);

	await expect(panel.getByLabel('Firma').locator('option:checked')).toHaveText(company);

	await panel.getByRole('button', { name: 'Schließen' }).click();

	await expect(activeFilters(page)).toBeVisible();

	await page.reload();

	await expect(shownTasks(page)).toContainText([task, small, empty]);
	await expect(activeFilters(page)).toHaveCount(0);
	await expect(sort.locator('option:checked')).toHaveText('Fläche in m²');
	await expect(page.getByRole('button', { name: 'Sortierrichtung: Absteigend' })).toBeVisible();
	await expect(columnCells(page, 'Firma')).toHaveCount(3);
});

test('a filter by trade finds the tasks of every company with it', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Kanal spülen ${run}`;
	const names = { project: `Kanalnetz ${run}`, run: `Kanal ${run}`, task };
	const { company, empty, projectId, small, subtask } = await seedListed(request, baseURL, names);
	const trade = `Tiefbau ${run}`;
	const providers = await listProviders(request);
	const provider = providers.find((entry) => entry.company === company);
	if (provider === undefined) throw new Error('The company of this test is missing in the list');
	await changeProvider(request, baseURL, { id: provider.id, values: { trades: [trade] } });
	await page.goto(`/projekte/${projectId}`);

	await expect(shownTasks(page)).toContainText([task, small, empty]);

	const form = await openFilter(page, 'Firma');
	await form.getByRole('radio', { name: 'Gewerk' }).check();
	await form.getByRole('combobox', { name: 'Gewerk' }).selectOption({ label: trade });
	await form.getByRole('button', { name: 'Anwenden' }).click();

	// Only a sub-task has a company with this trade: its task shows, and names it.
	await expect(shownTasks(page)).toContainText([small]);
	await expect(shownTasks(page).getByRole('link', { name: subtask })).toBeVisible();
	await expect(activeFilters(page).getByText(`Firma: Gewerk ${trade}`)).toBeVisible();

	await page.getByRole('tab', { name: 'Board' }).click();

	await expect(shownTasks(page)).toContainText([small]);
});

test('a half-typed date in a filter is refused in words', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Treppe abnehmen ${run}`;
	const names = { project: `Kellertreppe ${run}`, task };
	const { projectId, sectionId } = await seedFilled(request, baseURL, {
		company: `Beispiel Treppenbau ${run}`,
		names,
	});
	await seedTask(request, baseURL, { name: `Geländer prüfen ${run}`, projectId, sectionId });
	await page.goto(`/projekte/${projectId}`);
	const form = await openFilter(page, 'Abnahme');
	const from = form.getByLabel('Von');
	// Real keys, one part of the date each: `fill` would set a whole date at once.
	await from.focus();
	await page.keyboard.type('03');
	await form.getByRole('button', { name: 'Anwenden' }).click();

	await expect(form.getByRole('alert')).toHaveText('Bitte ein vollständiges Datum eingeben.');
	await expect(from).toBeFocused();
	await expect(activeFilters(page)).toHaveCount(0);
	await expect(shownTasks(page)).toHaveCount(2);

	// Day and month are the same, so the order of the two does not matter.
	await page.keyboard.type('03032027');
	await page.keyboard.press('Enter');

	await expect(activeFilters(page).getByText('Abnahme: ab 03.03.2027')).toBeVisible();
	await expect(shownTasks(page)).toContainText([task]);
});

test('house staff find no amount in columns, sort, filters or the answer', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Schacht öffnen ${run}`;
	const names = { project: `Regenwasser ${run}`, run: `Regen ${run}`, task };
	const { company, fields, projectId, small } = await seedListed(request, baseURL, names);
	const { context, page } = await member({
		baseURL,
		browser,
		email: exampleEmail(testInfo, 'peter.probe', 'filters'),
		name: `Peter Probe ${run}`,
		request,
		role: 'house_staff',
	});
	await letIn(request, baseURL, { level: 'write', person: context.request, projectId });
	const path = `${API_PATHS.projects}/${projectId}`;
	/** The amount field, the amounts of a task and a sub-task, and the contact details of a company. */
	const secrets = ['Kosten', fields.amount, '471147', '815239', '5550177', 'info@example.org'];
	const known = await request.get(path);
	const full = await known.text();

	// Someone from the Beirat gets the amounts, but nobody gets contact details here.
	expect(secrets.filter((secret) => full.includes(secret))).toStrictEqual(secrets.slice(0, 4));

	const answer = await context.request.get(path);

	expect(answer.status()).toBe(200);

	const body = await answer.text();

	expect(secrets.filter((secret) => body.includes(secret))).toStrictEqual([]);

	const visible = projectDetailSchema.parse(JSON.parse(body)).fields.map(({ name }) => name);

	expect(visible).toStrictEqual([
		'Angebotsnummer',
		'Fläche in m²',
		'Abnahme',
		'Stand',
		'Ansprechperson',
		'Firma',
	]);

	const asked: string[] = [];
	page.on('request', (sent) => {
		asked.push(new URL(sent.url()).pathname);
	});
	await page.goto(`/projekte/${projectId}`);

	await expect(shownTasks(page)).toHaveCount(3);
	await expect(page.getByLabel('Sortieren nach').locator('optgroup option')).toHaveText(visible);

	await page.getByRole('button', { exact: true, name: 'Spalten' }).click();
	const columns = page.getByRole('group', { exact: true, name: 'Spalten' });

	await expect(columns.locator('label')).toHaveText(visible);

	for (const name of visible) await columns.getByLabel(name).check();

	await expect(columnCells(page, 'Firma')).toHaveCount(3);

	const form = await openFilter(page, 'Firma');

	await expect(form.getByLabel('Feld', { exact: true }).locator('option')).toHaveText([
		'Bitte wählen',
		...visible,
	]);
	// Trades come from the list of service providers, which is not for house staff.
	await expect(form.getByLabel('Gewerk')).toHaveCount(0);

	await form.getByLabel(company).check();
	await form.getByRole('button', { name: 'Anwenden' }).click();

	await expect(shownTasks(page)).toContainText([small]);

	await page.waitForLoadState('networkidle');
	const source = await page.content();
	const shown = [...secrets, '4.711,47', '8.152,39'];

	expect(shown.filter((secret) => source.includes(secret))).toStrictEqual([]);
	expect(asked.filter((name) => name.startsWith(API_PATHS.providers))).toStrictEqual([]);

	await context.close();
});

test('fields are set up, filled in and deleted with the keyboard alone', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Zaun streichen ${run}`;
	const { projectId, taskId } = await seedProject(request, baseURL, {
		project: `Vorplatz ${run}`,
		task,
	});
	const card = await openFields(page, projectId);
	const add = card.getByRole('button', { name: 'Feld hinzufügen' });
	const name = card.getByLabel('Name des Feldes', { exact: true });

	// The name is missing first, then the type: the focus goes to what is wrong.
	await tabTo(page, add);
	await page.keyboard.press('Enter');

	await expect(name).toBeFocused();

	await page.keyboard.type('Farbe');
	await page.keyboard.press('Enter');

	await expect(card.getByLabel('Typ', { exact: true })).toBeFocused();

	// A letter picks an entry of a list without opening it, on every system.
	await page.keyboard.type('Auswahl');
	await tabTo(page, add);
	await page.keyboard.press('Enter');
	const options = card.getByRole('group', { name: 'Optionen von „Farbe“' });
	for (const option of ['Grün', 'Weiß']) {
		await tabTo(page, options.getByLabel('Neue Option für „Farbe“'));
		await page.keyboard.type(option);
		await page.keyboard.press('Enter');

		await expect(options.getByLabel(`Name der Option ${option}`)).toBeVisible();
	}
	await tabTo(page, options.getByRole('button', { name: 'Nach oben: Option Weiß' }), 'Shift+Tab');
	await page.keyboard.press('Enter');

	await expect(options.getByRole('listitem').first().getByRole('textbox')).toHaveValue('Weiß');

	await page.goto(`/aufgaben/${taskId}`);
	const panel = region(page, task);
	const color = panel.getByLabel('Farbe');
	await tabTo(page, color);
	await page.keyboard.type('Weiß');

	await expect(panel.getByText('hat das Feld Farbe geändert.')).toBeVisible();
	await expect(color).toBeFocused();
	await expect(color.locator('option:checked')).toHaveText('Weiß');

	await openFields(page, projectId);
	await tabTo(page, card.getByRole('button', { name: 'Löschen: Feld Farbe' }));
	await page.keyboard.press('Enter');
	const dialog = page.getByRole('dialog', { name: 'Feld „Farbe“ löschen?' });

	await expect(dialog).toContainText('Das Feld ist in 1 Aufgabe ausgefüllt.');

	await tabTo(page, dialog.getByRole('button', { name: 'Löschen' }));
	await page.keyboard.press('Enter');

	await expect(card.getByText('Das Feld „Farbe“ ist gelöscht.')).toBeVisible();
	await expect(name).toBeFocused();
});

test('columns, sort and filters work with the keyboard alone', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Brunnen reinigen ${run}`;
	const names = { project: `Brunnenhof ${run}`, run: `Brunnen ${run}`, task };
	const { empty, projectId, small } = await seedListed(request, baseURL, names);
	await page.goto(`/projekte/${projectId}`);

	await expect(shownTasks(page)).toContainText([task, small, empty]);

	const columns = page.getByRole('button', { exact: true, name: 'Spalten' });
	await tabTo(page, columns);
	await page.keyboard.press('Enter');
	const choices = page.getByRole('group', { exact: true, name: 'Spalten' });
	await tabTo(page, choices.getByLabel('Stand'));
	await page.keyboard.press('Space');

	await expect(columnCells(page, 'Stand')).toHaveCount(3);

	await page.keyboard.press('Escape');

	await expect(choices).toHaveCount(0);
	await expect(columns).toBeFocused();

	// A letter picks an entry of a list without opening it, on every system.
	await tabTo(page, page.getByLabel('Sortieren nach'), 'Shift+Tab');
	await page.keyboard.type('Fläche');

	await expect(shownTasks(page)).toContainText([small, task, empty]);

	await page.keyboard.press('Tab');
	await page.keyboard.press('Enter');

	await expect(shownTasks(page)).toContainText([task, small, empty]);
	await expect(page.getByRole('button', { name: 'Sortierrichtung: Absteigend' })).toBeFocused();

	await tabTo(page, filterButton(page));
	await page.keyboard.press('Enter');
	const form = filterForm(page);
	await tabTo(page, form.getByLabel('Feld', { exact: true }));
	await page.keyboard.type('Stand');
	await tabTo(page, form.getByLabel('Beauftragt'));
	await page.keyboard.press('Space');
	await tabTo(page, form.getByRole('button', { name: 'Anwenden' }));
	await page.keyboard.press('Enter');

	await expect(shownTasks(page)).toContainText([task]);
	await expect(activeFilters(page).getByText('Stand: Beauftragt')).toBeFocused();

	await page.keyboard.press('Tab');

	await expect(
		page.getByRole('button', { name: 'Filter entfernen: Stand: Beauftragt' }),
	).toBeFocused();

	await page.keyboard.press('Enter');

	await expect(shownTasks(page)).toHaveCount(3);
	await expect(filterButton(page)).toBeFocused();
});

test('no axe violations on columns and filters in light and dark', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Mauer verputzen ${run}`;
	const names = { project: `Gartenmauer ${run}`, run: `Mauer ${run}`, task };
	const { company, projectId, small } = await seedListed(request, baseURL, names);

	for (const colorScheme of schemes) {
		const label = (state: string): string => `${state} (${colorScheme})`;
		await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
		await page.goto(`/projekte/${projectId}`);

		await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);
		await expect(shownTasks(page)).toHaveCount(3);

		await page.getByLabel('Sortieren nach').selectOption({ label: 'Kosten' });
		await page.getByRole('button', { exact: true, name: 'Spalten' }).click();

		await expect(page.getByRole('group', { exact: true, name: 'Spalten' })).toBeVisible();

		await page.waitForLoadState('networkidle');
		await expectNoViolations(page, label('choosing columns'));

		const form = await openFilter(page, 'Kosten');
		await form.getByLabel('Von (€)').fill('viel');
		await form.getByRole('button', { name: 'Anwenden' }).click();

		await expect(form.getByRole('alert')).toContainText('Bitte einen Betrag eingeben');

		await expectNoViolations(page, label('a filter that is refused'));

		await form.getByLabel('Feld', { exact: true }).selectOption({ label: 'Firma' });
		await form.getByLabel(company).check();

		await expectNoViolations(page, label('a filter by a company'));

		await form.getByRole('button', { name: 'Anwenden' }).click();

		await expect(shownTasks(page)).toContainText([small]);

		await expectNoViolations(page, label('a filtered list'));

		await page.getByRole('tab', { name: 'Board' }).click();

		await expect(page.getByRole('group', { name: 'Board' })).toBeVisible();

		await expectNoViolations(page, label('a filtered board'));

		await page.getByRole('tab', { name: 'Liste' }).click();
	}
});

test('no axe violations on the fields in light and dark', async ({
	baseURL,
	browser,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Fenster prüfen ${run}`;
	const { projectId, taskId } = await seedFilled(request, baseURL, {
		company: `Beispiel Fensterbau ${run}`,
		names: { project: `Fenster ${run}`, task },
	});
	const reader = await member({
		baseURL,
		browser,
		email: exampleEmail(testInfo, 'mia.muster', 'fields'),
		name: `Mia Muster ${run}`,
		request,
		role: 'house_staff',
	});
	const { page: readerPage } = reader;
	await letIn(request, baseURL, { level: 'read', person: reader.context.request, projectId });

	for (const colorScheme of schemes) {
		const label = (state: string): string => `${state} (${colorScheme})`;
		await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
		const card = await openFields(page, projectId);

		await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);

		await card.getByRole('button', { name: 'Feld hinzufügen' }).click();

		await expect(card.getByText('Bitte einen Typ wählen.')).toBeVisible();

		await page.waitForLoadState('networkidle');
		await expectNoViolations(page, label('field settings'));

		await card.getByRole('button', { name: 'Löschen: Feld Kosten' }).click();

		await expect(page.getByRole('dialog', { name: 'Feld „Kosten“ löschen?' })).toBeVisible();

		await expectNoViolations(page, label('question before deleting a field'));

		await page.goto(`/aufgaben/${taskId}`);
		const panel = region(page, task);
		const area = panel.getByLabel('Fläche in m²');
		await area.fill('viel');
		await area.press('Enter');

		await expect(panel.getByRole('alert')).toContainText('Bitte eine Zahl eingeben');
		await expect(panel.getByRole('link', { name: 'Zum Dienstleister' })).toBeVisible();

		await page.waitForLoadState('networkidle');
		await expectNoViolations(page, label('fields of a task'));

		await readerPage.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
		await readerPage.goto(`/aufgaben/${taskId}`);

		await expect(region(readerPage, task).getByText('A-2027-14')).toBeVisible();

		await expectNoViolations(readerPage, label('fields to read only'));
	}

	await reader.context.close();
});

test('the fields fit a narrow screen', async ({ baseURL, page, request }, testInfo) => {
	test.skip(testInfo.project.name !== 'phone', 'phone only');

	// Invented words, too long to be in a dictionary.
	// cspell:disable
	const names = {
		project: `Treppenhausbeleuchtungserneuerung${testInfo.repeatEachIndex}${testInfo.retry}`,
		task: `Bewegungsmelderinstallationsplanung${testInfo.repeatEachIndex}${testInfo.retry}`,
	};
	const field = 'Kostenvoranschlagsgenehmigungsverfahren';
	const company = `Elektroinstallationsmeisterbetriebsgesellschaft${testInfo.repeatEachIndex}${testInfo.retry}`;
	const option = 'Eigentümerversammlungsbeschlusserforderlich';
	// cspell:enable
	const seeded = await seedFilled(request, baseURL, { company, names });
	const { projectId, providerId, taskId } = seeded;
	const fieldId = await seedField(request, baseURL, projectId, { name: field, type: 'choice' });
	const value = await seedOption(request, baseURL, { fieldId, name: option });
	await seedValue(request, baseURL, { fieldId, request: { type: 'choice', value }, taskId });
	await useNarrow(page);
	const card = await openFields(page, projectId);

	await expect(card.getByLabel(`Name der Option ${option}`)).toBeVisible();

	await expectFitsNarrow(page, 'field settings');

	await page.goto(`/aufgaben/${taskId}`);

	await expect(page.getByLabel(field)).toBeVisible();
	await expect(page.getByRole('link', { name: 'Zum Dienstleister' })).toBeVisible();

	await expectFitsNarrow(page, 'fields of a task');

	await page.goto(`/projekte/${projectId}`);
	await page.getByRole('button', { exact: true, name: 'Spalten' }).click();
	await page.getByRole('group', { exact: true, name: 'Spalten' }).getByLabel(field).check();

	await expect(columnCells(page, field)).toHaveText(option);

	const form = await openFilter(page, field);
	await form.getByLabel(option).check();

	await expectFitsNarrow(page, 'form of a filter');

	await form.getByRole('button', { name: 'Anwenden' }).click();

	await expect(activeFilters(page).getByText(option)).toBeVisible();

	await expectFitsNarrow(page, 'list with a filter');

	await page.goto(`/dienstleister/${providerId}`);

	await expect(region(page, 'Aufgaben').getByRole('link', { name: names.task })).toBeVisible();

	await expectFitsNarrow(page, 'tasks of a service provider');
});

test('two changes at once never both win, and none fails', async ({
	baseURL,
	request,
}, testInfo) => {
	test.skip(testInfo.project.name !== 'desktop', 'No page is involved: once is enough.');

	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const { projectId, taskId } = await seedProject(request, baseURL, {
		project: `Gleichzeitig ${run}`,
		task: `Zwei auf einmal ${run}`,
	});
	const headers = writeHeaders(baseURL);
	const providerField = await seedField(request, baseURL, projectId, {
		name: 'Firma',
		type: 'provider',
	});
	const outcomes = new Set<string>();

	for (let round = 0; round < ROUNDS; round += 1) {
		// A field is deleted as unused while someone fills it in. The deletion starts a little later each
		// time, so that each of the two comes first now and then.
		const fieldId = await seedField(request, baseURL, projectId, {
			name: `Feld ${round}`,
			type: 'text',
		});
		const text = { type: 'text', value: 'eingetragen' } as const;
		const [filled, deleted] = await Promise.all([
			sendValue(request, baseURL, { fieldId, request: text, taskId }),
			setTimeout(round).then(async () =>
				request.delete(`${API_PATHS.fields}/${fieldId}`, { data: { used: 0 }, headers }),
			),
		]);
		outcomes.add(`field: ${filled.status()} and ${deleted.status()}`);

		// A company is deleted while someone chooses it.
		const providerId = await seedProvider(request, baseURL, { company: `Eilig ${round} ${run}` });
		const provider = { type: 'provider', value: providerId } as const;
		const [chosen, removed] = await Promise.all([
			sendValue(request, baseURL, { fieldId: providerField, request: provider, taskId }),
			setTimeout(round).then(async () =>
				request.delete(`${API_PATHS.providers}/${providerId}`, { headers }),
			),
		]);
		outcomes.add(`company: ${chosen.status()} and ${removed.status()}`);
	}

	// Whoever comes first wins, and the other one is told why not. Which one that is depends on the
	// timing, and one side may win every round. So this proves that no round ended with both changes made
	// or with an error of the server, not that each order came up.
	const allowed = new Set([
		'company: 204 and 409',
		'company: 409 and 204',
		'field: 204 and 409',
		'field: 404 and 204',
	]);

	expect([...outcomes].filter((outcome) => !allowed.has(outcome))).toStrictEqual([]);
});
