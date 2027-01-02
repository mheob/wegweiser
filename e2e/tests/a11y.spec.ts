// cspell:ignore filechooser msdownload
import type { Locator, Page } from '@playwright/test';
import type { RichBlock } from '@wegweiser/shared';

import { expectNoViolations } from '#support/axe';
import { exampleEmail, expect, newPersonContext, test } from '#support/fixtures';
import { acceptInvitation, invitePerson } from '#support/people';
import { region, seedAttachment, seedComment, seedProject } from '#support/projects';
import { SIGNED_OUT } from '#support/stack';

const schemes = ['light', 'dark'] as const;
// A well-formed invitation token (43 characters), invented. The tests never click.
const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789_-ABCDE';

const text = (value: string): { text: string; type: 'text' } => ({ text: value, type: 'text' });
const paragraph = (value: string): RichBlock => ({ content: [text(value)], type: 'paragraph' });

/** A page to check and the main heading that shows it has rendered. */
interface Target {
	readonly heading: string;
	readonly path: string;
}

/**
 * Opens each page in light and dark and checks it once its main heading and data have rendered.
 *
 * @param page - The page.
 * @param targets - The pages.
 */
async function checkPages(page: Page, targets: readonly Target[]): Promise<void> {
	for (const colorScheme of schemes) {
		await page.emulateMedia({ colorScheme });
		for (const { heading, path } of targets) {
			await page.goto(path);

			await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);
			// The boot script sets the theme before Angular renders: wait for rendered content, or axe
			// could scan an empty `<app-root>` and pass without checking anything.
			await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();

			// Lists load after the heading (people, passkeys): check them too.
			await page.waitForLoadState('networkidle');
			await expectNoViolations(page, `${path} (${colorScheme})`);
		}
	}
}

test('no axe violations on the signed-in pages in light and dark', async ({ page }) => {
	await checkPages(page, [
		{ heading: 'Übersicht', path: '/' },
		{ heading: 'Einstellungen', path: '/einstellungen' },
		{ heading: 'Sicherheit', path: '/einstellungen/sicherheit' },
		{ heading: 'Personen', path: '/personen' },
		{ heading: 'Verlauf der Rechte', path: '/personen/verlauf' },
		{ heading: 'Wartung', path: '/wartung' },
	]);
});

test('no axe violations on the help pages in light and dark', async ({ page }) => {
	await checkPages(page, [
		{ heading: 'Hilfe', path: '/hilfe' },
		{ heading: 'Eine Person einladen', path: '/hilfe/admin-invite' },
		{ heading: 'Eigene Felder nutzen', path: '/hilfe/projects-fields' },
		{ heading: 'Aufgaben sortieren und filtern', path: '/hilfe/projects-filter' },
		{ heading: 'Dienstleister pflegen', path: '/hilfe/projects-providers' },
		{ heading: 'Wartungen anlegen', path: '/hilfe/maintenance-entries' },
		{ heading: 'Durchführungen protokollieren', path: '/hilfe/maintenance-log' },
		{ heading: 'Wöchentliche Kontrollen bestätigen', path: '/hilfe/maintenance-weeks' },
		{ heading: 'Begriffe', path: '/hilfe/begriffe' },
	]);
});

/**
 * Checks the open menus of the description's toolbar: the text styles, and on a small screen the
 * buttons that do not fit into the row.
 *
 * @param page - A task.
 * @param label - Names a state for the report.
 */
async function checkToolbarMenus(page: Page, label: (state: string) => string): Promise<void> {
	const toolbar = page.getByRole('toolbar', { name: 'Formatierung' }).first();
	await toolbar.getByRole('button', { name: /^Textstil/u }).click();

	await expect(toolbar.getByRole('menuitemradio', { name: 'Text' })).toBeFocused();

	await expectNoViolations(page, label('text style menu'));
	await page.keyboard.press('Escape');

	const size = page.viewportSize();
	await page.setViewportSize({ height: 640, width: 320 });
	await toolbar.getByRole('button', { name: 'Weitere Formatierungen' }).click();

	await expect(toolbar.getByRole('menuitem', { name: 'Formatierung löschen' })).toBeVisible();

	await expectNoViolations(page, label('more formatting menu'));
	await page.keyboard.press('Escape');
	if (size) await page.setViewportSize(size);
}

/**
 * Opens the link form, whether the button is in the row or in the menu at its end.
 *
 * @param toolbar - The toolbar of an editor.
 */
async function openLinkForm(toolbar: Locator): Promise<void> {
	const button = toolbar.getByRole('button', { exact: true, name: 'Link' });
	if (await button.isVisible()) {
		await button.click();
		return;
	}
	await toolbar.getByRole('button', { name: 'Weitere Formatierungen' }).click();
	await toolbar.getByRole('menuitemcheckbox', { name: 'Link' }).click();
}

test('no axe violations in the task panel with its editors and comments', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Keller entrümpeln ${run}`;
	const { taskId } = await seedProject(request, baseURL, { project: `Ordnung ${run}`, task });
	await seedComment(request, baseURL, {
		body: {
			content: [
				{ attrs: { level: 1 }, content: [text('Stand')], type: 'heading' },
				{ content: [{ content: [paragraph('Container')], type: 'listItem' }], type: 'bulletList' },
				{ content: [paragraph('So war es vereinbart.')], type: 'blockquote' },
				{ content: [text('1 Container')], type: 'codeBlock' },
				{
					content: [
						{
							marks: [{ attrs: { href: 'https://example.org/' }, type: 'link' }],
							text: 'Angebot',
							type: 'text',
						},
					],
					type: 'paragraph',
				},
			],
			type: 'doc',
		},
		taskId,
	});
	const comments = region(page, 'Kommentare');

	for (const colorScheme of schemes) {
		const label = (state: string): string => `${state} (${colorScheme})`;
		await page.emulateMedia({ colorScheme });
		await page.goto(`/aufgaben/${taskId}`);

		await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);
		await expect(page.getByRole('textbox', { name: 'Beschreibung' })).toBeVisible();
		await expect(comments.getByRole('textbox', { name: 'Neuer Kommentar' })).toBeVisible();
		await expect(comments.getByRole('link', { name: 'Angebot' })).toBeVisible();

		await page.waitForLoadState('networkidle');
		await expectNoViolations(page, label('task panel'));
		await checkToolbarMenus(page, label);

		await comments.getByRole('button', { name: 'Bearbeiten' }).click();
		const editing = comments.getByRole('textbox', { name: 'Kommentar bearbeiten' });

		await expect(editing).toBeFocused();

		await comments.getByText('Tastenkürzel').first().click();
		await openLinkForm(comments.getByRole('toolbar', { name: 'Formatierung' }).first());

		await expect(comments.getByLabel('Adresse des Links')).toBeFocused();

		await expectNoViolations(page, label('editing a comment'));

		await comments.getByRole('button', { name: 'Abbrechen' }).last().click();
		await comments.getByRole('button', { name: 'Löschen' }).click();

		await expect(page.getByRole('dialog', { name: 'Kommentar löschen?' })).toBeVisible();

		await expectNoViolations(page, label('deleting a comment'));
	}
});

test.describe('signed out', () => {
	test.use({ storageState: SIGNED_OUT });

	test('no axe violations on the sign-in and invitation pages in light and dark', async ({
		page,
	}) => {
		await checkPages(page, [
			{ heading: 'Anmelden', path: '/anmelden' },
			{ heading: 'Willkommen bei WEGweiser', path: `/einladung#${TOKEN}` },
		]);
	});

	test('no axe violations on the public help pages in light and dark', async ({ page }) => {
		await checkPages(page, [
			{ heading: 'Hilfe', path: '/hilfe' },
			{ heading: 'Mit Passkey anmelden', path: '/hilfe/sign-in-passkey' },
			{ heading: 'Begriffe', path: '/hilfe/begriffe' },
		]);
	});
});

test('no axe violations on the setup page in light and dark', async ({
	baseURL,
	browser,
	request,
}, testInfo) => {
	const link = await invitePerson(request, baseURL, {
		email: exampleEmail(testInfo, 'max.muster', 'a11y'),
		name: 'Max Muster',
		roles: ['property_management'],
	});
	const context = await newPersonContext(browser);
	const person = await context.newPage();
	await acceptInvitation(person, link);

	await checkPages(person, [{ heading: 'Zugang einrichten', path: '/einrichten' }]);

	await context.close();
});

test('no axe violations on the files of a task in light and dark', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Angebote sammeln ${run}`;
	const { taskId } = await seedProject(request, baseURL, { project: `Dach ${run}`, task });
	const file = { bytes: Buffer.from('Beispiel'), name: 'quote.txt', type: 'text/plain' };
	await seedAttachment(request, baseURL, { file, taskId });
	const panel = region(page, task);

	for (const colorScheme of schemes) {
		await page.emulateMedia({ colorScheme });
		await page.goto(`/aufgaben/${taskId}`);

		await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);
		await expect(panel.getByRole('link', { name: file.name })).toBeVisible();

		// A refused file stays in the list with its message.
		const chooser = page.waitForEvent('filechooser');
		await panel.getByRole('button', { name: 'Datei hinzufügen' }).click();
		const selection = await chooser;
		await selection.setFiles({
			buffer: Buffer.from('Beispiel'),
			mimeType: 'application/x-msdownload',
			name: 'setup.exe',
		});

		await expect(panel.getByRole('alert')).toContainText('Dieser Dateityp ist nicht erlaubt.');

		await page.waitForLoadState('networkidle');
		await expectNoViolations(page, `task with files (${colorScheme})`);

		await panel.getByRole('button', { exact: true, name: 'Löschen' }).first().click();
		const dialog = page.getByRole('dialog', { name: `„${file.name}“ löschen?` });

		await expect(dialog).toBeVisible();

		await expectNoViolations(page, `delete a file (${colorScheme})`);
	}
});
