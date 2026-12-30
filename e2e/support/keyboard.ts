import { expect, type Locator, type Page } from '@playwright/test';

/** More presses than any page of the app has stops. */
const MOST_STOPS = 100;

/**
 * Moves the focus with `Tab` until it is on the target, as a person without a mouse does.
 *
 * @param page - The page.
 * @param target - What the focus should reach.
 * @param key - `Tab`, or `Shift+Tab` to go back.
 */
async function tabTo(page: Page, target: Locator, key: 'Shift+Tab' | 'Tab' = 'Tab'): Promise<void> {
	await expect(target).toBeVisible();
	for (let stop = 0; stop < MOST_STOPS; stop += 1) {
		// oxlint-disable-next-line eslint/no-await-in-loop -- one key after the other
		if (await target.evaluate((element) => element === document.activeElement)) return;
		// oxlint-disable-next-line eslint/no-await-in-loop -- one key after the other
		await page.keyboard.press(key);
	}
	await expect(target).toBeFocused();
}

export { tabTo };
