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

/**
 * @param page - The page.
 * @param target - What is pressed with the keyboard.
 */
async function press(page: Page, target: Locator): Promise<void> {
	// A dialog sets its own focus as it opens, and what was there before it gets it back: going
	// forward reaches every control from both.
	await tabTo(page, target);
	await page.keyboard.press('Enter');
}

/**
 * Moves the focus to a field with the keyboard and types a date whose day and month are the same:
 * their order in the field is the browser's.
 *
 * @param page - The page.
 * @param field - The date field.
 * @param value - The day as `yyyy-MM-dd`.
 */
async function typeDay(page: Page, field: Locator, value: string): Promise<void> {
	await tabTo(page, field);
	const [year = '', month = '', date = ''] = value.split('-');
	expect(month).toBe(date);
	await page.keyboard.type(`${date}${month}${year}`);
	await expect(field).toHaveValue(value);
}

export { press, tabTo, typeDay };
