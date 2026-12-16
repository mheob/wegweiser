import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const paths = ['/', '/einstellungen'];
const schemes = ['light', 'dark'] as const;

test('no axe violations on overview and settings in light and dark', async ({ page }) => {
	for (const colorScheme of schemes) {
		await page.emulateMedia({ colorScheme });
		for (const path of paths) {
			await page.goto(path);

			await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);
			// The inline boot script sets the theme before Angular renders: wait for rendered content, or
			// axe could scan an empty `<app-root>` and pass without checking anything.
			await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

			const { violations } = await new AxeBuilder({ page })
				.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
				.analyze();

			expect(violations, `${path} (${colorScheme})`).toEqual([]);
		}
	}
});
