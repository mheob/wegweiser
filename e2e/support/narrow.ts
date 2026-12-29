import { expect, type Page } from '@playwright/test';

/** The narrowest phone the app supports, in CSS pixels. */
const NARROW = 320;

/**
 * Makes the page as narrow as the narrowest phone, with the large text. Call it before the first
 * `goto`.
 *
 * @param page - The page.
 */
async function useNarrowLargeText(page: Page): Promise<void> {
	await page.addInitScript(() => {
		globalThis.localStorage.setItem('wg.settings', '{"textSize":"large"}');
	});
	await page.setViewportSize({ height: 568, width: NARROW });
}

/**
 * Checks that the page, once its content is there, does not scroll sideways.
 *
 * @param page - The narrow page.
 * @param label - Names the page in a failure.
 */
async function expectFitsNarrow(page: Page, label: string): Promise<void> {
	await expect(page.locator('html[data-textsize="large"]')).toHaveCount(1);
	await page.waitForLoadState('networkidle');
	// Against the fixed width: a mobile browser widens `window.innerWidth` to what overflows.
	const width = await page.evaluate(() => document.documentElement.scrollWidth);
	expect(width, label).toBeLessThanOrEqual(NARROW);
}

export { expectFitsNarrow, useNarrowLargeText };
