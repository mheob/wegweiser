import { expect, type Page } from '@playwright/test';
import { API_PATHS, type Locale, projectListResponseSchema } from '@wegweiser/shared';

import type { Shot } from '#screenshots/shots';
import { seedField, seedOption } from '#support/fields';
import { writeHeaders } from '#support/people';
import { seedProject } from '#support/projects';
import { listProviders, seedProvider } from '#support/providers';

/** A moment the pages never show; the clock stands still there so that no date or time varies. */
const FROZEN_AT = new Date('2026-06-15T10:00:00+02:00');
const NO_CONTENT = 204;
const MASK_COLOR = '#e9e1d9';

/** Invented companies for the shot of the service providers. */
const PROVIDERS = [
	{ company: 'Beispiel Dachbau', phone: '+49 800 5550101', trades: ['Dach'] },
	{
		company: 'Grünwerk Gartenbau',
		phone: '+49 800 5550102',
		trades: ['Gartenpflege', 'Winterdienst'],
	},
	{ company: 'Müller Wärme GmbH', phone: '+49 800 5550103', trades: ['Heizung', 'Sanitär'] },
];

/** The invented project for the shot of the fields. */
const PROJECT = { project: 'Dachsanierung', task: 'Angebote einholen' };

/** Where and how a shot is taken. */
interface ShotContext {
	/** The `baseURL` fixture. */
	readonly baseURL: string | undefined;
	/** The language of the image. */
	readonly language: Locale;
}

/**
 * Sets the language: a signed-in person's is the one of the account, a visitor's the one of the
 * device (the app reads it from the device's settings before it starts).
 *
 * @param page - The page.
 * @param shot - The shot.
 * @param context - Where and how it is taken.
 */
async function setLanguage(page: Page, shot: Shot, context: ShotContext): Promise<void> {
	if (shot.signedOut !== true) {
		const saved = await page.request.put(API_PATHS.meLocale, {
			data: { locale: context.language },
			headers: writeHeaders(context.baseURL),
		});
		expect(saved.status(), await saved.text()).toBe(NO_CONTENT);
	}
	await page.addInitScript((value) => {
		globalThis.localStorage.setItem('wg.settings', JSON.stringify({ language: value }));
	}, context.language);
}

/**
 * Fills the list of service providers once: the shots of all languages share one database.
 *
 * @param page - The page of the admin.
 * @param context - Where and how the shot is taken.
 */
async function fillProviders(page: Page, context: ShotContext): Promise<void> {
	const known = await listProviders(page.request);
	if (known.length > 0) return;
	for (const provider of PROVIDERS) {
		// oxlint-disable-next-line eslint/no-await-in-loop -- one after the other
		await seedProvider(page.request, context.baseURL, provider);
	}
}

/**
 * Creates the invented project with its fields.
 *
 * @param page - The page of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @returns The id of the project.
 */
async function seedFields(page: Page, baseURL: string | undefined): Promise<string> {
	const { request } = page;
	const { projectId } = await seedProject(request, baseURL, PROJECT);
	await seedField(request, baseURL, projectId, { name: 'Kosten', type: 'amount' });
	await seedField(request, baseURL, projectId, { name: 'Firma', type: 'provider' });
	const fieldId = await seedField(request, baseURL, projectId, { name: 'Stand', type: 'choice' });
	await seedOption(request, baseURL, { fieldId, name: 'Angefragt' });
	await seedOption(request, baseURL, { fieldId, name: 'Beauftragt' });
	return projectId;
}

/**
 * Fills in what a page shows, once: the shots of all languages share one database.
 *
 * @param page - The page of the admin.
 * @param shot - The shot.
 * @param context - Where and how it is taken.
 * @returns The page to open.
 */
async function fill(page: Page, shot: Shot, context: ShotContext): Promise<string> {
	if (shot.providers === true) await fillProviders(page, context);
	if (shot.fields !== true) return shot.route;
	const listed = await page.request.get(API_PATHS.projects);
	const { projects } = projectListResponseSchema.parse(await listed.json());
	const known = projects.find(({ name }) => name === PROJECT.project);
	return shot.route.replace(':id', known?.id ?? (await seedFields(page, context.baseURL)));
}

/**
 * @param page - The settings of a project.
 */
async function scrollToFields(page: Page): Promise<void> {
	const card = page.locator('section[aria-labelledby="settings-fields-heading"]');
	await expect(card.getByRole('group').getByRole('listitem')).toHaveCount(2);
	await card.evaluate((element) => {
		element.scrollIntoView({ block: 'start' });
	});
}

/**
 * Opens the page of a shot in the shown language, light and with the normal text size, and waits
 * until it is quiet.
 *
 * @param page - The page.
 * @param shot - The shot.
 * @param context - Where and how it is taken.
 */
async function openShot(page: Page, shot: Shot, context: ShotContext): Promise<void> {
	await setLanguage(page, shot, context);
	const route = await fill(page, shot, context);
	await page.clock.install({ time: FROZEN_AT });
	await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
	await page.goto(route);

	await expect(page.locator(`html[lang="${context.language}"]`)).toHaveCount(1);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await page.waitForLoadState('networkidle');
	if (shot.fields === true) await scrollToFields(page);
	await page.evaluate(async () => {
		await document.fonts.ready;
	});
}

/**
 * Takes a shot: compares the page with the checked-in image, or writes it (`--update-snapshots`).
 *
 * @param page - The page.
 * @param shot - The shot.
 * @param context - Where and how it is taken.
 */
async function takeShot(page: Page, shot: Shot, context: ShotContext): Promise<void> {
	await openShot(page, shot, context);

	await expect(page).toHaveScreenshot([context.language, shot.file], {
		animations: 'disabled',
		caret: 'hide',
		mask: shot.mask === undefined ? [] : [page.getByText(shot.mask)],
		// A neutral tone of the app's surfaces, not Playwright's pink.
		maskColor: MASK_COLOR,
		// A little room for anti-aliasing. A count, not a share of the image, and a small one: one new
		// word, such as an entry in the sidebar, changes a few hundred pixels.
		maxDiffPixels: 50,
	});
}

export { takeShot };
