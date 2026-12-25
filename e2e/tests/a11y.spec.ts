import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { exampleEmail, expect, newPersonContext, test } from '#support/fixtures';
import { acceptInvitation, invitePerson } from '#support/people';
import { SIGNED_OUT } from '#support/stack';

const schemes = ['light', 'dark'] as const;
// A well-formed invitation token (43 characters), invented. The tests never click.
const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789_-ABCDE';

/** A page to check and the main heading that shows it has rendered. */
interface Target {
	readonly heading: string;
	readonly path: string;
}

/**
 * Checks the page as it is now with axe against WCAG 2.2 AA.
 *
 * @param page - The page.
 * @param label - Names the page and scheme in a failure.
 */
async function expectNoViolations(page: Page, label: string): Promise<void> {
	// On a phone the sticky tab bar covers the content below the fold at load, and axe's target size
	// rule counts that covered part. A target's size is about the target (WCAG 2.5.8), so the bar
	// scrolls with the page during the scan; it stays in the scan itself. The style is removed after
	// the scan, so the page is left as it was.
	const style = await page.addStyleTag({ content: '.wg-body .wg-tabbar { position: static; }' });
	let violations: Awaited<ReturnType<AxeBuilder['analyze']>>['violations'];
	try {
		({ violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
			.analyze());
	} finally {
		await style.evaluate((element) => {
			if (element instanceof Element) element.remove();
		});
	}

	expect(violations, label).toStrictEqual([]);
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
		{ heading: 'Hilfe', path: '/hilfe' },
		{ heading: 'Eine Person einladen', path: '/hilfe/admin-invite' },
		{ heading: 'Begriffe', path: '/hilfe/begriffe' },
	]);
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
