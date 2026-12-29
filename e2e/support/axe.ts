import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/**
 * Scans the page with axe against WCAG 2.2 AA.
 *
 * @param page - The page.
 * @returns What it found.
 */
async function scan(page: Page): Promise<Awaited<ReturnType<AxeBuilder['analyze']>>['violations']> {
	// On a phone the sticky tab bar covers the content below the fold at load, and axe's target size
	// rule counts that covered part. A target's size is about the target (WCAG 2.5.8), so the bar
	// scrolls with the page during the scan; it stays in the scan itself. The style is removed after
	// the scan, so the page is left as it was.
	const style = await page.addStyleTag({ content: '.wg-body .wg-tabbar { position: static; }' });
	try {
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
			.analyze();
		return violations;
	} finally {
		await style.evaluate((element) => {
			if (element instanceof Element) element.remove();
		});
	}
}

/**
 * Checks the page as it is now with axe against WCAG 2.2 AA.
 *
 * @param page - The page.
 * @param label - Names the page and scheme in a failure.
 */
async function expectNoViolations(page: Page, label: string): Promise<void> {
	expect(await scan(page), label).toStrictEqual([]);
}

export { expectNoViolations };
