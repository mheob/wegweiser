// cspell:ignore filechooser msdownload
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import type { Locator, Page, Route } from '@playwright/test';
import { API_PATHS } from '@wegweiser/shared';

import { collectViolations, expectPolicy, violations } from '#support/csp';
import { expect, newPersonRequest, test } from '#support/fixtures';
import { tabTo } from '#support/keyboard';
import { writeHeaders } from '#support/people';
import { region, seedProject } from '#support/projects';

// Against the image with the storage on disk. Signed in as the admin of the setup project; every
// test has a task of its own. All files are invented.

/** Far above the API's limit of 100 KiB for a JSON body. */
const LARGE_BYTES = 3 * 1024 * 1024;

/** A file as a person chooses it. */
interface Chosen {
	readonly name: string;
	readonly mimeType: string;
	readonly buffer: Buffer;
}

const NOTE: Chosen = {
	buffer: Buffer.from('Ablesewerte: Haus 1, Haus 2\n'),
	mimeType: 'text/plain',
	name: 'note.txt',
};

/**
 * Chooses files with the keyboard alone, from wherever the focus is.
 *
 * @param page - A task.
 * @param panel - Its panel.
 * @param files - What is chosen.
 */
async function chooseByKeyboard(page: Page, panel: Locator, files: Chosen[]): Promise<void> {
	// Waiting switches on the interception of the browser's dialog, and Playwright does not await
	// that: a key that follows at once can overtake it, and the choice is lost. So the wait starts
	// before the way to the button, whose answers from the page come after the switch.
	const chooser = page.waitForEvent('filechooser');
	await tabTo(page, panel.getByRole('button', { name: 'Datei hinzufügen' }));
	await page.keyboard.press('Enter');
	const selection = await chooser;
	await selection.setFiles(files);
}

/**
 * Downloads a file with the keyboard and reads what was saved.
 *
 * @param page - A task.
 * @param link - The link of the file, which the focus can reach with `Tab` or `Shift+Tab`.
 * @param key - Which of both.
 * @returns The name and the bytes of the saved file.
 */
async function downloadByKeyboard(
	page: Page,
	link: Locator,
	key: 'Shift+Tab' | 'Tab',
): Promise<{ readonly name: string; readonly bytes: Buffer }> {
	await tabTo(page, link, key);
	const download = page.waitForEvent('download');
	await page.keyboard.press('Enter');
	const saved = await download;
	return { bytes: await readFile(await saved.path()), name: saved.suggestedFilename() };
}

test.beforeEach(async ({ context }) => {
	await collectViolations(context);
});

test('a person attaches, downloads and deletes files with the keyboard alone', async ({
	baseURL,
	page,
	playwright,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Unterlagen ablegen ${run}`;
	const { taskId } = await seedProject(request, baseURL, { project: `Heizung ${run}`, task });
	const scan: Chosen = {
		buffer: randomBytes(LARGE_BYTES),
		mimeType: 'application/pdf',
		name: 'gutachten.pdf',
	};
	expectPolicy(await page.goto(`/aufgaben/${taskId}`));
	const panel = region(page, task);
	const files = region(page, 'Dateien');
	await chooseByKeyboard(page, panel, [scan]);

	const scanLink = files.getByRole('link', { name: scan.name });

	await expect(scanLink).toBeVisible();
	await expect(files.getByRole('status')).toHaveText(`„${scan.name}“ ist hochgeladen.`);

	await chooseByKeyboard(page, panel, [NOTE]);
	const noteLink = files.getByRole('link', { name: NOTE.name });

	await expect(noteLink).toBeVisible();
	await expect(files.getByRole('listitem')).toHaveCount(2);

	// What comes back is what went up.
	const savedScan = await downloadByKeyboard(page, scanLink, 'Shift+Tab');

	expect(savedScan.name).toBe(scan.name);
	expect(savedScan.bytes.equals(scan.buffer), 'the bytes of the large file').toBe(true);

	const savedNote = await downloadByKeyboard(page, noteLink, 'Tab');

	expect(savedNote.bytes.equals(NOTE.buffer), 'the bytes of the text file').toBe(true);

	const address = await scanLink.getAttribute('href');
	const answer = await request.get(address ?? '');

	expect(answer.headers()['content-disposition']).toContain('attachment');
	expect(answer.headers()['x-content-type-options']).toBe('nosniff');

	const stranger = await newPersonRequest(playwright);
	const refused = await stranger.get(address ?? '');

	expect(refused.status()).toBe(401);

	await stranger.dispose();

	// The first file is deleted: the focus goes on to the next one.
	await tabTo(
		page,
		files.getByRole('listitem').filter({ hasText: scan.name }).getByRole('button'),
		'Shift+Tab',
	);
	await page.keyboard.press('Enter');
	const dialog = page.getByRole('dialog', { name: `„${scan.name}“ löschen?` });
	await tabTo(page, dialog.getByRole('button', { name: 'Löschen' }));
	await page.keyboard.press('Enter');

	await expect(scanLink).toHaveCount(0);
	await expect(noteLink).toBeFocused();

	const gone = await request.get(address ?? '');

	expect(gone.status()).toBe(404);

	await page.reload();

	await expect(noteLink).toBeVisible();
	await expect(files.getByRole('listitem')).toHaveCount(1);
	expect(await violations(page)).toStrictEqual([]);
});

test('a file of a type that is not allowed is refused, by the page and by the API', async ({
	baseURL,
	page,
	request,
}, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Programm prüfen ${run}`;
	const { taskId } = await seedProject(request, baseURL, { project: `Aufzug ${run}`, task });
	const program: Chosen = {
		buffer: Buffer.from('Beispiel'),
		mimeType: 'application/x-msdownload',
		name: 'setup.exe',
	};
	const announced = await request.post(`${API_PATHS.tasks}/${taskId}/attachments`, {
		data: { name: program.name, size: program.buffer.length, type: program.mimeType },
		headers: writeHeaders(baseURL),
	});

	expect(announced.status()).toBe(400);

	await page.goto(`/aufgaben/${taskId}`);
	const panel = region(page, task);
	const files = region(page, 'Dateien');
	await chooseByKeyboard(page, panel, [program]);

	await expect(files.getByRole('alert')).toContainText('Dieser Dateityp ist nicht erlaubt.');
	await expect(files.getByRole('button', { name: 'Erneut hochladen' })).toHaveCount(0);

	await tabTo(page, files.getByRole('button', { name: 'Entfernen' }), 'Shift+Tab');
	await page.keyboard.press('Enter');

	await expect(files.getByRole('alert')).toHaveCount(0);
	await expect(files.getByRole('button', { name: 'Datei hinzufügen' })).toBeFocused();
	await expect(files.getByText('Keine Dateien.')).toBeVisible();
	expect(await violations(page)).toStrictEqual([]);
});

test('an upload is cancelled with the keyboard', async ({ baseURL, page, request }, testInfo) => {
	const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
	const task = `Versand abbrechen ${run}`;
	const { taskId } = await seedProject(request, baseURL, { project: `Garten ${run}`, task });
	// The bytes never arrive: the request is held until the page ends it.
	const held: Route[] = [];
	await page.route('**/api/uploads/*', (route) => {
		held.push(route);
	});
	await page.goto(`/aufgaben/${taskId}`);
	const panel = region(page, task);
	const files = region(page, 'Dateien');
	await chooseByKeyboard(page, panel, [NOTE]);
	const cancel = files.getByRole('button', { name: 'Abbrechen' });

	await expect(files.getByRole('progressbar', { name: NOTE.name })).toBeVisible();

	await tabTo(page, cancel, 'Shift+Tab');
	const removed = page.waitForResponse((response) => response.request().method() === 'DELETE');
	await page.keyboard.press('Enter');

	const answer = await removed;

	expect(answer.status()).toBe(204);
	await expect(cancel).toHaveCount(0);
	await expect(files.getByRole('button', { name: 'Datei hinzufügen' })).toBeFocused();
	await expect(files.getByText('Keine Dateien.')).toBeVisible();
});
