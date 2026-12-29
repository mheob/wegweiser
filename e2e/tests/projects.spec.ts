import type { APIRequestContext, Browser, BrowserContext, Locator, Page } from '@playwright/test';
import {
	API_PATHS,
	createdResponseSchema,
	projectDetailSchema,
	type Role,
} from '@wegweiser/shared';

import { expectNoViolations } from '#support/axe';
import { exampleEmail, expect, newPersonContext, test } from '#support/fixtures';
import { acceptInvitation, invitePerson, setUpPasskey, writeHeaders } from '#support/people';
import { addVirtualAuthenticator } from '#support/virtual-authenticator';

// Signed in as the admin of the setup project, except where a person of their own is set up. Every
// test makes its own project and people: the projects and the workers share one database.

const schemes = ['light', 'dark'] as const;
/** The narrowest phone the app supports, in CSS pixels. */
const NARROW = 320;

/** A person the test invited and set up, signed in in a context of their own. */
interface Member {
	readonly context: BrowserContext;
	readonly page: Page;
}

/** What a member needs. */
interface Invite {
	readonly baseURL: string | undefined;
	readonly browser: Browser;
	readonly email: string;
	readonly name: string;
	readonly request: APIRequestContext;
	readonly role: Role;
}

/**
 * Invites a person through the API, lets them accept and sets up a passkey.
 *
 * @param invite - Who to invite, and with what.
 * @returns Their context and page, on the overview.
 */
async function member(invite: Invite): Promise<Member> {
	const link = await invitePerson(invite.request, invite.baseURL, {
		email: invite.email,
		name: invite.name,
		roles: [invite.role],
	});
	const context = await newPersonContext(invite.browser);
	const page = await context.newPage();
	await addVirtualAuthenticator(page);
	await acceptInvitation(page, link);
	await setUpPasskey(page);
	return { context, page };
}

/**
 * Creates a project with one task through the API, as the admin.
 *
 * @param request - The API client of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @param names - The names of both.
 * @returns The ids of the project and the task.
 */
async function seedProject(
	request: APIRequestContext,
	baseURL: string | undefined,
	names: { readonly project: string; readonly task: string },
): Promise<{ readonly projectId: string; readonly taskId: string }> {
	const headers = writeHeaders(baseURL);
	const created = await request.post(API_PATHS.projects, {
		data: { name: names.project },
		headers,
	});

	expect(created.status()).toBe(201);

	const { id: projectId } = createdResponseSchema.parse(await created.json());
	const detail = await request.get(`${API_PATHS.projects}/${projectId}`);
	const [section] = projectDetailSchema.parse(await detail.json()).sections;
	const task = await request.post(`${API_PATHS.projects}/${projectId}/tasks`, {
		data: { name: names.task, sectionId: section?.id },
		headers,
	});

	expect(task.status()).toBe(201);

	return { projectId, taskId: createdResponseSchema.parse(await task.json()).id };
}

/**
 * @param page - The page.
 * @param name - The heading.
 * @returns The list section or the task panel that is named by its heading.
 */
const region = (page: Page, name: string): Locator =>
	page.getByRole('region', { exact: true, name });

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
	await page.addInitScript(() => {
		globalThis.localStorage.setItem('wg.settings', '{"textSize":"large"}');
	});
	await page.setViewportSize({ height: 568, width: NARROW });
	const targets = [
		{ path: '/projekte', ready: names.project },
		{ path: `/projekte/${projectId}`, ready: names.task },
		{ path: `/aufgaben/${taskId}`, ready: 'Unteraufgaben' },
		{ path: `/projekte/${projectId}/einstellungen`, ready: 'Rechte je Rolle' },
	];

	for (const { path, ready } of targets) {
		await page.goto(path);

		await expect(page.locator('html[data-textsize="large"]')).toHaveCount(1);
		await expect(page.getByText(ready).first()).toBeVisible();

		await page.waitForLoadState('networkidle');
		// Against the fixed width: a mobile browser widens `window.innerWidth` to what overflows.
		const width = await page.evaluate(() => document.documentElement.scrollWidth);

		expect(width, path).toBeLessThanOrEqual(NARROW);
	}
});
