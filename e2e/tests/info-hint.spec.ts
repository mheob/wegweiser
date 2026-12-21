import { AxeBuilder } from '@axe-core/playwright';

import { expect, test } from '#support/fixtures';

// Signed in as the admin of the setup project.

const HINT = 'Warum brauche ich einen zweiten Zugang?';
const schemes = ['light', 'dark'] as const;

test('the info-i hint on the security page opens, links to its guide and closes with Escape', async ({
	page,
}) => {
	await page.goto('/einstellungen/sicherheit');
	const button = page.getByRole('button', { name: HINT });

	await expect(button).toHaveAttribute('aria-expanded', 'false');

	await button.click();

	await expect(button).toHaveAttribute('aria-expanded', 'true');

	const popover = page.getByRole('group', { name: HINT });

	await expect(popover).toContainText('zweiten Anmeldeweg');

	await page.keyboard.press('Escape');

	await expect(button).toHaveAttribute('aria-expanded', 'false');
	await expect(button).toBeFocused();

	await button.click();
	await popover.getByRole('link', { name: 'Mehr in der Hilfe' }).click();

	await expect(page).toHaveURL(/\/hilfe\/settings-security$/u);
});

for (const colorScheme of schemes) {
	test(`the open hint has no axe violations in ${colorScheme}`, async ({ page }) => {
		await page.emulateMedia({ colorScheme });
		await page.goto('/einstellungen/sicherheit');

		await expect(page.locator(`html[data-theme="${colorScheme}"]`)).toHaveCount(1);

		await page.getByRole('button', { name: HINT }).click();

		await expect(page.getByRole('group', { name: HINT })).toBeVisible();

		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
			.analyze();

		expect(violations).toStrictEqual([]);
	});
}
