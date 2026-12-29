import { API_PATHS, meResponseSchema } from '@wegweiser/shared';

import { expectNoViolations } from '#support/axe';
import { exampleEmail, expect, test } from '#support/fixtures';
import { expectFitsNarrow, useNarrowLargeText } from '#support/narrow';
import { changeTask, member, region, seedProject } from '#support/projects';

// Signed in as the admin of the setup project, except where a person of their own is set up. All
// tests share one database, and a task given to the role `board` reaches every board member, the
// admin included. The start page shows the five tasks with the earliest dates, so a test that looks
// for its task there gives it a date long ago.

const schemes = ['light', 'dark'] as const;
const NEXT = 'Meine nächsten Aufgaben';

test('a board member finds a task of their role, opens it and ticks it off', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const names = { project: `Fassade ${run}`, task: `Gerüst bestellen ${run}` };
	const { taskId } = await seedProject(request, baseURL, names);
	await changeTask(request, baseURL, {
		taskId,
		values: { due: '2020-01-02', responsible: [{ kind: 'role', role: 'board' }] },
	});
	const { context, page } = await member({
		baseURL,
		browser,
		email: exampleEmail(testInfo, 'paula.probe', 'my-tasks'),
		name: `Paula Probe ${run}`,
		request,
		role: 'board',
	});
	await page.goto('/');
	const next = page.getByRole('list', { name: NEXT }).getByRole('listitem');
	const entry = next.filter({ hasText: names.task });

	await expect(entry).toContainText(names.project);
	await expect(entry).toContainText('02.01.2020');
	await expect(entry).toContainText('Überfällig');

	const projects = page.getByRole('list', { exact: true, name: 'Projekte' }).getByRole('listitem');

	await expect(projects.filter({ hasText: names.project })).toContainText('1 offene Aufgabe');

	// Closing leads back to the start page, with the focus on the link.
	await entry.getByRole('link', { name: names.task }).click();
	await region(page, names.task).getByRole('button', { name: 'Schließen' }).click();

	await expect(page).toHaveURL((url) => url.pathname === '/');
	await expect(entry.getByRole('link', { name: names.task })).toBeFocused();

	await page.getByRole('link', { name: `Alle ansehen: ${NEXT}` }).click();

	await expect(page).toHaveURL(/\/meine-aufgaben$/u);
	await expect(page.getByRole('heading', { level: 1, name: 'Meine Aufgaben' })).toBeVisible();

	const row = page.getByRole('row').filter({ hasText: names.task });

	await expect(region(page, 'Überfällig').getByRole('link', { name: names.task })).toBeVisible();
	await expect(row).toContainText(names.project);

	// Not `check()`: the row goes as soon as the server agreed, and `check()` looks at it again.
	await row.getByRole('checkbox', { name: `„${names.task}“ erledigt` }).click();

	await expect(page.getByText(`„${names.task}“ ist erledigt.`, { exact: true })).toBeVisible();
	await expect(row).toHaveCount(0);

	await page.getByRole('checkbox', { name: 'Auch erledigte' }).check();

	await expect(region(page, 'Erledigt').getByRole('link', { name: names.task })).toBeVisible();

	await context.close();
});

test('closing a task leads back to my tasks, also after a reload', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Protokoll lesen ${run}`;
	const { taskId } = await seedProject(request, baseURL, { project: `Sitzung ${run}`, task });
	const me = await request.get(API_PATHS.me);
	const { id } = meResponseSchema.parse(await me.json());
	await changeTask(request, baseURL, {
		taskId,
		values: { responsible: [{ id, kind: 'person' }] },
	});
	await page.goto('/meine-aufgaben');
	const link = region(page, 'Ohne Datum').getByRole('link', { name: task });
	const panel = region(page, task);
	await link.click();

	await expect(page).toHaveURL(new RegExp(`/aufgaben/${taskId}$`, 'u'));

	await panel.getByRole('button', { name: 'Schließen' }).click();

	await expect(page).toHaveURL(/\/meine-aufgaben$/u);
	await expect(link).toBeFocused();

	await link.click();

	await expect(panel).toBeVisible();

	// The browser keeps where the task was opened from.
	await page.reload();

	await expect(page).toHaveURL(new RegExp(`/aufgaben/${taskId}$`, 'u'));

	await panel.getByRole('button', { name: 'Schließen' }).click();

	await expect(page).toHaveURL(/\/meine-aufgaben$/u);
	await expect(link).toBeFocused();
});

test('house staff see neither the task nor the project', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const names = { project: `Rücklage planen ${run}`, task: `Zahlen vergleichen ${run}` };
	const { taskId } = await seedProject(request, baseURL, names);
	// Without a date it comes last on the start pages of the other tests.
	await changeTask(request, baseURL, {
		taskId,
		values: { responsible: [{ kind: 'role', role: 'board' }] },
	});
	const { context, page } = await member({
		baseURL,
		browser,
		email: exampleEmail(testInfo, 'otto.muster', 'my-tasks'),
		name: `Otto Muster ${run}`,
		request,
		role: 'house_staff',
	});
	await page.goto('/');

	await expect(page.getByText('Du hast keine offenen Aufgaben.')).toBeVisible();
	await expect(page.getByText('Du hast keine laufenden Projekte.')).toBeVisible();
	await expect(page.getByText(names.task)).toHaveCount(0);
	await expect(page.getByText(names.project)).toHaveCount(0);

	await page.goto('/meine-aufgaben');
	await page.getByRole('checkbox', { name: 'Auch beteiligt' }).check();

	await expect(page.getByText('Du hast keine offenen Aufgaben.')).toBeVisible();
	await expect(page.getByText(names.task)).toHaveCount(0);

	await page.goto(`/aufgaben/${taskId}`);

	await expect(page.getByRole('heading', { name: 'Seite nicht gefunden' })).toBeVisible();

	await context.close();
});

test('no axe violations on the start page and my tasks in light and dark', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const names = { project: `Hausordnung ${run}`, task: `Entwurf schreiben ${run}` };
	const { taskId } = await seedProject(request, baseURL, names);
	const me = await request.get(API_PATHS.me);
	const { id } = meResponseSchema.parse(await me.json());
	await changeTask(request, baseURL, {
		taskId,
		values: { due: '2019-06-02', priority: 'high', responsible: [{ id, kind: 'person' }] },
	});

	for (const colorScheme of schemes) {
		await page.emulateMedia({ colorScheme });
		for (const path of ['/', '/meine-aufgaben']) {
			await page.goto(path);

			await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);
			await expect(page.getByRole('link', { name: names.task })).toBeVisible();

			await page.waitForLoadState('networkidle');
			await expectNoViolations(page, `${path} (${colorScheme})`);
		}
	}
});

test('the start page and my tasks fit a narrow screen with large text', async ({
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
		project: `Eigentümerversammlungsprotokollarchivierung${run}`,
		task: `Betriebskostenabrechnungsprüfungsunterlagen${run}`,
	};
	// cspell:enable
	const { taskId } = await seedProject(request, baseURL, names);
	const me = await request.get(API_PATHS.me);
	const { id } = meResponseSchema.parse(await me.json());
	await changeTask(request, baseURL, {
		taskId,
		values: { due: '2019-01-02', priority: 'high', responsible: [{ id, kind: 'person' }] },
	});
	await useNarrowLargeText(page);

	for (const path of ['/', '/meine-aufgaben']) {
		await page.goto(path);

		await expect(page.getByRole('link', { name: names.task })).toBeVisible();

		await expectFitsNarrow(page, path);
	}
});
