import { API_PATHS } from '@wegweiser/shared';

import { expectNoViolations } from '#support/axe';
import { exampleEmail, expect, test } from '#support/fixtures';
import { tabTo } from '#support/keyboard';
import { expectFitsNarrow, useNarrowLargeText } from '#support/narrow';
import { writeHeaders } from '#support/people';
import { dragTask, member, region, seedProject, seedTask, taskItem } from '#support/projects';

// Signed in as the admin of the setup project, except where a person of their own is set up. Every
// test makes its own project and people: the projects and the workers share one database.

const schemes = ['light', 'dark'] as const;
/** The width of the `desktop` project, in CSS pixels. */
const DESKTOP = 1280;
/** A point at the upper edge of a row or card: above its middle, so a task goes before it. */
const UPPER_EDGE = { x: 24, y: 4 } as const;

test('a board member works on a task in a project the admin created', async ({
	baseURL,
	browser,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const project = `Dachsanierung ${run}`;
	const task = `Angebote einholen ${run}`;
	const subtask = `Firmen anrufen ${run}`;
	const boardName = `Paula Probe ${run}`;
	const people = { baseURL, browser, request };

	await page.goto('/projekte');
	await page.getByRole('button', { name: 'Projekt anlegen' }).click();
	const dialog = page.getByRole('dialog', { name: 'Projekt anlegen' });
	await dialog.getByLabel('Name des Projekts').fill(project);
	await dialog.getByRole('button', { name: 'Anlegen' }).click();

	await expect(page.getByRole('status').filter({ hasText: project })).toBeVisible();

	await page.getByRole('link', { name: project }).click();

	await expect(page.getByRole('heading', { level: 1, name: project })).toBeVisible();

	const projectPath = new URL(page.url()).pathname;
	const board = await member({
		...people,
		email: exampleEmail(testInfo, 'paula.probe', 'projects'),
		name: boardName,
		role: 'board',
	});
	const { page: boardPage } = board;
	await boardPage.goto(projectPath);
	const todo = region(boardPage, 'Zu erledigen');
	await todo.getByLabel('Aufgabe hinzufügen').fill(task);
	await todo.getByLabel('Aufgabe hinzufügen').press('Enter');
	await todo.getByRole('link', { name: task }).click();

	await expect(boardPage).toHaveURL(/\/aufgaben\//u);

	const taskPath = new URL(boardPage.url()).pathname;
	const panel = region(boardPage, task);
	await panel.getByLabel('Unteraufgabe hinzufügen').fill(subtask);
	await panel.getByLabel('Unteraufgabe hinzufügen').press('Enter');

	await expect(panel.getByRole('link', { name: subtask })).toBeVisible();

	const responsible = panel.locator('details#task-responsible');
	await responsible.locator('summary').click();
	await responsible.getByRole('checkbox', { name: boardName }).check();

	await expect(panel.getByText('hat die Verantwortlichen geändert')).toBeVisible();

	await panel.getByLabel('Fällig').fill('2027-03-15');
	await panel.getByLabel('Fällig').press('Enter');

	await expect(panel.getByText('auf den 15.03.2027 gesetzt')).toBeVisible();

	await panel.getByRole('button', { name: 'Schließen' }).click();
	const row = boardPage.getByRole('row').filter({ hasText: task });

	await expect(row).toContainText('15.03.2027');
	await expect(row).toContainText(boardName);

	await row.getByRole('button', { name: 'Verschieben' }).click();
	await row.getByRole('button', { name: 'In den Abschnitt In Arbeit' }).click();
	const progress = region(boardPage, 'In Arbeit');

	await expect(progress.getByRole('link', { name: task })).toBeVisible();

	await progress.getByRole('checkbox', { name: `„${task}“ erledigt` }).check();

	await expect(progress.getByRole('link', { name: task })).toHaveCount(0);

	await boardPage.reload();
	await boardPage.getByLabel('Anzeigen').selectOption({ label: 'Erledigte' });

	await expect(progress.getByRole('link', { name: task })).toBeVisible();

	// The property management edits tasks but neither deletes them nor sets up the project.
	const management = await member({
		...people,
		email: exampleEmail(testInfo, 'max.muster', 'projects'),
		name: `Max Muster ${run}`,
		role: 'property_management',
	});
	const { page: managerPage } = management;
	await managerPage.goto(taskPath);

	await expect(region(managerPage, task).getByLabel('Name')).toHaveValue(task);
	await expect(managerPage.getByRole('button', { name: 'Löschen' })).toHaveCount(0);

	const refused = await management.context.request.delete(
		`${API_PATHS.tasks}/${taskPath.split('/').at(-1)}`,
		{ headers: writeHeaders(baseURL) },
	);

	expect(refused.status()).toBe(403);

	await managerPage.goto(projectPath);

	await expect(managerPage.getByRole('heading', { level: 1, name: project })).toBeVisible();
	await expect(managerPage.getByRole('link', { name: 'Projekteinstellungen' })).toHaveCount(0);

	// House staff have no access unless the project grants it.
	const staff = await member({
		...people,
		email: exampleEmail(testInfo, 'otto.muster', 'projects'),
		name: `Otto Muster ${run}`,
		role: 'house_staff',
	});
	const { page: staffPage } = staff;
	await staffPage.goto('/projekte');

	await expect(staffPage.getByText('Noch gibt es keine Projekte für dich.')).toBeVisible();
	await expect(staffPage.getByRole('link', { name: project })).toHaveCount(0);

	await staffPage.goto(projectPath);

	await expect(staffPage.getByRole('heading', { name: 'Seite nicht gefunden' })).toBeVisible();

	await board.context.close();
	await management.context.close();
	await staff.context.close();
});

test('a comment is written, edited and deleted with the keyboard, and others see it', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Angebot vergleichen ${run}`;
	const { taskId } = await seedProject(request, baseURL, { project: `Fassade ${run}`, task });
	const taskPath = `/aufgaben/${taskId}`;
	const authorName = `Erika Muster ${run}`;
	const author = await member({
		baseURL,
		browser,
		email: exampleEmail(testInfo, 'erika.muster', 'comments'),
		name: authorName,
		request,
		role: 'board',
	});
	const reader = await member({
		baseURL,
		browser,
		email: exampleEmail(testInfo, 'max.beispiel', 'comments'),
		name: `Max Beispiel ${run}`,
		request,
		role: 'property_management',
	});
	const { page } = author;
	await page.goto(taskPath);
	const panel = region(page, task);
	const comments = region(page, 'Kommentare');
	const write = comments.getByRole('textbox', { name: 'Neuer Kommentar' });
	const entries = comments.getByRole('listitem').filter({ hasText: authorName });

	await expect(comments.getByText('Noch keine Kommentare.')).toBeVisible();

	await tabTo(page, write);
	await page.keyboard.type('Bitte ');
	await page.keyboard.press('ControlOrMeta+b');
	await page.keyboard.type('bis Freitag');
	await page.keyboard.press('ControlOrMeta+b');
	await page.keyboard.press('Enter');
	await page.keyboard.press('ControlOrMeta+Shift+8');
	await page.keyboard.type('Angebot A');
	await page.keyboard.press('Enter');
	await page.keyboard.type('Angebot B');
	await page.keyboard.press('ControlOrMeta+Enter');

	await expect(entries).toHaveCount(1);
	await expect(entries.locator('strong').filter({ hasText: 'bis Freitag' })).toBeVisible();
	await expect(entries.locator('ul > li')).toHaveText(['Angebot A', 'Angebot B']);
	// The box is empty again, and whoever wrote can go on writing.
	await expect(write).toHaveText('');
	await expect(write).toBeFocused();
	await expect(entries.getByText('bearbeitet', { exact: true })).toHaveCount(0);

	const { page: readerPage } = reader;
	await readerPage.goto(taskPath);
	const seen = region(readerPage, 'Kommentare').getByRole('listitem');

	await expect(seen.locator('strong').filter({ hasText: 'bis Freitag' })).toBeVisible();
	await expect(seen.locator('ul > li')).toHaveText(['Angebot A', 'Angebot B']);
	await expect(seen.getByRole('button', { name: 'Bearbeiten' })).toHaveCount(0);
	await expect(seen.getByRole('button', { name: 'Löschen' })).toHaveCount(0);

	// Half written, then the task is closed and opened again without loading the page anew.
	await page.keyboard.type('Halb geschrieben');
	await tabTo(page, panel.getByRole('button', { name: 'Schließen' }), 'Shift+Tab');
	await page.keyboard.press('Enter');

	await expect(panel).toHaveCount(0);

	await tabTo(page, page.getByRole('link', { name: task }));
	await page.keyboard.press('Enter');

	await expect(write).toHaveText('Halb geschrieben');

	const edit = entries.getByRole('button', { name: 'Bearbeiten' });
	await tabTo(page, edit);
	await page.keyboard.press('Enter');
	const editing = comments.getByRole('textbox', { name: 'Kommentar bearbeiten' });

	await expect(editing).toBeFocused();

	await page.keyboard.press('ControlOrMeta+a');
	await page.keyboard.type('Bitte bis Montag');
	await page.keyboard.press('ControlOrMeta+Enter');

	await expect(editing).toHaveCount(0);
	await expect(entries).toContainText('Bitte bis Montag');
	await expect(entries.getByText('bearbeitet', { exact: true })).toBeVisible();
	await expect(edit).toBeFocused();
	await expect(write).toHaveText('Halb geschrieben');

	await readerPage.reload();

	await expect(seen).toContainText('Bitte bis Montag');
	await expect(seen.getByText('bearbeitet', { exact: true })).toBeVisible();

	await tabTo(page, entries.getByRole('button', { name: 'Löschen' }));
	await page.keyboard.press('Enter');
	const confirm = page.getByRole('dialog', { name: 'Kommentar löschen?' });

	await expect(confirm).toBeVisible();

	await tabTo(page, confirm.getByRole('button', { name: 'Löschen' }));
	await page.keyboard.press('Enter');

	await expect(comments.getByText('Noch keine Kommentare.')).toBeVisible();
	await expect(comments.getByRole('heading', { name: 'Kommentare' })).toBeFocused();
	await expect(panel.getByText(`hat einen Kommentar von ${authorName} gelöscht.`)).toBeVisible();

	await readerPage.reload();

	await expect(region(readerPage, 'Kommentare').getByText('Noch keine Kommentare.')).toBeVisible();

	await author.context.close();
	await reader.context.close();
});

test('no axe violations on the list, the task panel and the settings in light and dark', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const names = { project: `Gartenpflege ${run}`, task: `Hecke schneiden ${run}` };
	const { projectId, taskId } = await seedProject(request, baseURL, names);
	const targets = [
		{ heading: 'Projekte', path: '/projekte', ready: names.project },
		{ heading: names.project, path: `/projekte/${projectId}`, ready: names.task },
		// Beside the list the task is named by an `h2`, alone on a narrow screen by the `h1`.
		{ heading: names.task, path: `/aufgaben/${taskId}`, ready: 'Unteraufgaben' },
		{
			heading: 'Projekteinstellungen',
			path: `/projekte/${projectId}/einstellungen`,
			ready: 'Rechte je Rolle',
		},
	];

	for (const colorScheme of schemes) {
		await page.emulateMedia({ colorScheme });
		for (const { heading, path, ready } of targets) {
			await page.goto(path);

			await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);
			await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible();
			await expect(page.getByText(ready).first()).toBeVisible();

			await page.waitForLoadState('networkidle');
			await expectNoViolations(page, `${path} (${colorScheme})`);
		}
	}
});

test('no axe violations on the board in light and dark', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const names = { project: `Kellerausbau ${run}`, task: `Lüftung prüfen ${run}` };
	const { projectId, taskId } = await seedProject(request, baseURL, names);
	await page.goto(`/projekte/${projectId}`);
	await page.getByRole('tab', { name: 'Board' }).click();

	await expect(page.getByRole('group', { exact: true, name: 'Board' })).toBeVisible();

	// The choice is kept. Above 960 px the second page shows the board beside the task.
	const targets = [
		{ path: `/projekte/${projectId}`, ready: names.task },
		{ path: `/aufgaben/${taskId}`, ready: 'Unteraufgaben' },
	];

	for (const colorScheme of schemes) {
		await page.emulateMedia({ colorScheme });
		for (const { path, ready } of targets) {
			await page.goto(path);

			await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);
			await expect(page.getByText(ready).first()).toBeVisible();

			await page.waitForLoadState('networkidle');
			await expectNoViolations(page, `${path}, board (${colorScheme})`);
		}
	}
});

test('projects and tasks fit a narrow screen with large text', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	test.skip(testInfo.project.name !== 'phone', 'phone only');

	// One long word each: nothing to wrap at.
	const run = `${testInfo.repeatEachIndex}${testInfo.retry}`;

	// Invented words, too long to be in a dictionary.
	// cspell:disable
	const names = {
		project: `Wohnungseigentümergemeinschaftsversammlungsvorbereitung${run}`,
		task: `Heizkostenabrechnungsunterlagenzusammenstellung${run}`,
	};
	// cspell:enable
	const { projectId, taskId } = await seedProject(request, baseURL, names);
	await useNarrowLargeText(page);
	const targets = [
		{ path: '/projekte', ready: names.project },
		{ path: `/projekte/${projectId}`, ready: names.task },
		{ path: `/aufgaben/${taskId}`, ready: 'Unteraufgaben' },
		{ path: `/projekte/${projectId}/einstellungen`, ready: 'Rechte je Rolle' },
	];

	for (const { path, ready } of targets) {
		await page.goto(path);

		await expect(page.getByText(ready).first()).toBeVisible();

		await expectFitsNarrow(page, path);
	}

	await page.goto(`/projekte/${projectId}`);
	await page.getByRole('tab', { name: 'Board' }).click();

	await expect(taskItem(page, names.task)).toBeVisible();

	await expectFitsNarrow(page, 'board');
});

test('a board member moves a card by the menu and duplicates its task', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Handwerker beauftragen ${run}`;
	const { projectId } = await seedProject(request, baseURL, {
		project: `Treppenhaus ${run}`,
		task,
	});
	const { context, page } = await member({
		baseURL,
		browser,
		email: exampleEmail(testInfo, 'max.probe', 'board-view'),
		name: `Max Probe ${run}`,
		request,
		role: 'board',
	});
	await page.goto(`/projekte/${projectId}`);
	await page.getByRole('tab', { name: 'Board' }).click();
	const todo = region(page, 'Zu erledigen');
	const progress = region(page, 'In Arbeit');

	await expect(page.getByRole('group', { exact: true, name: 'Board' })).toBeVisible();
	await expect(todo.getByText('1 Aufgabe', { exact: true })).toBeVisible();

	const card = taskItem(page, task);
	await card.getByRole('button', { name: 'Verschieben' }).click();
	await card.getByRole('button', { name: 'In den Abschnitt In Arbeit' }).click();

	await expect(progress.getByRole('link', { name: task })).toBeVisible();
	await expect(todo.getByRole('link', { name: task })).toHaveCount(0);

	await page.reload();

	await expect(page.getByRole('tab', { name: 'Board' })).toHaveAttribute('aria-selected', 'true');

	await progress.getByRole('link', { name: task }).click();
	const panel = region(page, task);

	await expect(panel).toBeVisible();

	const original = page.url();
	await panel.getByRole('button', { name: 'Duplizieren' }).click();
	const dialog = page.getByRole('dialog', { name: `„${task}“ duplizieren` });
	const section = dialog.getByLabel('Abschnitt für die Kopie');

	await expect(section.locator('option:checked')).toHaveText('In Arbeit');

	await section.selectOption({ label: 'Zu erledigen' });
	await dialog.getByRole('button', { name: 'Duplizieren' }).click();

	await expect(
		page.getByText(`„${task}“ ist kopiert. Du siehst jetzt die Kopie.`, { exact: true }),
	).toBeVisible();
	await expect(dialog).toHaveCount(0);
	await expect(page).toHaveURL(/\/aufgaben\//u);
	await expect(page).not.toHaveURL(original);

	await panel.getByRole('button', { name: 'Schließen' }).click();

	await expect(page).toHaveURL(new RegExp(`/projekte/${projectId}$`, 'u'));
	await expect(todo.getByRole('link', { name: task })).toBeVisible();
	await expect(progress.getByRole('link', { name: task })).toBeVisible();

	await context.close();
});

test('tasks are dragged with the mouse in the list and on the board', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	test.skip(testInfo.project.name !== 'desktop', 'Dragging is for a mouse; a phone has the menu.');

	const run = `${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const first = `Plan zeichnen ${run}`;
	const second = `Material bestellen ${run}`;
	const { projectId, sectionId } = await seedProject(request, baseURL, {
		project: `Spielplatz ${run}`,
		task: first,
	});
	await seedTask(request, baseURL, { name: second, projectId, sectionId });
	await page.goto(`/projekte/${projectId}`);
	const todo = region(page, 'Zu erledigen');
	const progress = region(page, 'In Arbeit');
	const done = region(page, 'Erledigt');

	await expect(todo.getByRole('link')).toHaveText([first, second]);

	// Within a section: the second task before the first.
	await dragTask(page, taskItem(page, second), {
		position: UPPER_EDGE,
		target: taskItem(page, first),
	});

	await expect(todo.getByRole('link')).toHaveText([second, first]);

	// Into another, empty section.
	await dragTask(page, taskItem(page, second), { target: progress.getByRole('heading') });

	await expect(progress.getByRole('link')).toHaveText([second]);
	await expect(todo.getByRole('link')).toHaveText([first]);

	await page.getByRole('tab', { name: 'Board' }).click();

	await expect(page.getByRole('group', { exact: true, name: 'Board' })).toBeVisible();
	await expect(progress.getByRole('link')).toHaveText([second]);

	// Into another column, before the card that is there.
	await dragTask(page, taskItem(page, first), {
		position: UPPER_EDGE,
		target: taskItem(page, second),
	});

	await expect(progress.getByRole('link')).toHaveText([first, second]);

	// Within a column, then into an empty one.
	await dragTask(page, taskItem(page, second), {
		position: UPPER_EDGE,
		target: taskItem(page, first),
	});

	await expect(progress.getByRole('link')).toHaveText([second, first]);

	await dragTask(page, taskItem(page, first), { target: done.getByRole('heading') });

	await expect(done.getByRole('link')).toHaveText([first]);

	// The server has it, not just the page.
	await page.reload();

	await expect(progress.getByRole('link')).toHaveText([second]);
	await expect(done.getByRole('link')).toHaveText([first]);
	await expect(todo.getByRole('link')).toHaveCount(0);
});

test('the board stays usable beside an open task', async ({ baseURL, page, request }, testInfo) => {
	test.skip(testInfo.project.name !== 'desktop', 'On a phone an open task is a page of its own.');

	const run = `${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Angebot prüfen ${run}`;
	const { projectId } = await seedProject(request, baseURL, { project: `Aufzug ${run}`, task });
	await page.goto(`/projekte/${projectId}`);
	await page.getByRole('tab', { name: 'Board' }).click();
	const board = page.getByRole('group', { exact: true, name: 'Board' });
	const card = taskItem(page, task);
	await card.getByRole('link', { name: task }).click();
	const panel = region(page, task);

	await expect(panel).toBeVisible();
	await expect(board).toBeVisible();

	// Side by side, and only the board scrolls sideways.
	const boardBox = await board.boundingBox();
	const panelBox = await panel.boundingBox();
	if (boardBox === null || panelBox === null) throw new Error('The board or the task has no box');

	expect(boardBox.x + boardBox.width).toBeLessThanOrEqual(panelBox.x);

	const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);

	expect(pageWidth).toBeLessThanOrEqual(DESKTOP);

	const hidden = await board.evaluate((element) => element.scrollWidth - element.clientWidth);

	expect(hidden).toBeGreaterThan(0);

	const last = region(page, 'Erledigt').getByRole('heading');
	await last.scrollIntoViewIfNeeded();

	await expect(last).toBeInViewport();

	// Each side shows what the other one changes.
	await panel.getByLabel('Priorität').selectOption({ label: 'Hoch' });

	await expect(card).toContainText('Hoch');

	await card.getByRole('button', { name: 'Verschieben' }).click();
	await card.getByRole('button', { name: 'In den Abschnitt In Arbeit' }).click();

	await expect(region(page, 'In Arbeit').getByRole('link', { name: task })).toBeVisible();
	await expect(panel.getByText('in den Abschnitt In Arbeit verschoben')).toBeVisible();

	await panel.getByRole('button', { name: 'Schließen' }).click();

	await expect(panel).toHaveCount(0);
	await expect(card.getByRole('link', { name: task })).toBeFocused();
});
