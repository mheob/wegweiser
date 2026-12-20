import { expect, type Page } from '@playwright/test';
import { API_PATHS, type Locale } from '@wegweiser/shared';

import type { Shot } from '#screenshots/shots';
import { writeHeaders } from '#support/people';

/** A moment the pages never show; the clock stands still there so that no date or time varies. */
const FROZEN_AT = new Date('2026-06-15T10:00:00+02:00');
const NO_CONTENT = 204;
const MASK_COLOR = '#e9e1d9';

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
 * Opens the page of a shot in the shown language, light and with the normal text size, and waits
 * until it is quiet.
 *
 * @param page - The page.
 * @param shot - The shot.
 * @param context - Where and how it is taken.
 */
async function openShot(page: Page, shot: Shot, context: ShotContext): Promise<void> {
	await setLanguage(page, shot, context);
	await page.clock.install({ time: FROZEN_AT });
	await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
	await page.goto(shot.route);

	await expect(page.locator(`html[lang="${context.language}"]`)).toHaveCount(1);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await page.waitForLoadState('networkidle');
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
		// A little room for anti-aliasing; a changed screen is far above it.
		maxDiffPixelRatio: 0.002,
		// A neutral tone of the app's surfaces, not Playwright's pink.
		maskColor: MASK_COLOR,
		mask: shot.mask === undefined ? [] : [page.getByText(shot.mask)],
	});
}

export { takeShot };
