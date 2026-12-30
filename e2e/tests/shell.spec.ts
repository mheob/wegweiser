import type { Page } from '@playwright/test';

import { expect, test } from '#support/fixtures';
import { FIRST_ADMIN, SIGNED_OUT } from '#support/stack';

// Signed in as the admin of the setup project, except where a test says otherwise.

const MAX_TABS = 20;

/** A project that does not exist: the shortest page in the frame, whatever other tests create. */
const SHORT_PAGE = '/projekte/00000000-0000-4000-8000-000000000000';

/**
 * Presses Tab until the focused element has the given text.
 *
 * @param page - The page.
 * @param text - The text of the element to reach.
 * @throws {Error} When {@link MAX_TABS} presses do not reach it.
 */
async function tabTo(page: Page, text: string): Promise<void> {
	for (let presses = 0; presses < MAX_TABS; presses += 1) {
		await page.keyboard.press('Tab');
		const focused = await page.evaluate(() => document.activeElement?.textContent.trim());
		if (focused === text) return;
	}
	throw new Error(`Tab did not reach "${text}" in ${MAX_TABS} presses`);
}

const FOCUS_PRESSES = 40;

/** The box of an element in viewport pixels. */
interface Box {
	readonly bottom: number;
	readonly left: number;
	readonly right: number;
	readonly top: number;
}

/** What {@link focusedRing} reads: the focused element, its focus ring and the sticky bars. */
interface FocusState {
	readonly bars: readonly (Box & { readonly contains: boolean; readonly name: string })[];
	readonly exempt: boolean;
	readonly label: string;
	/** The box of the focused element, extended by its focus ring (outline width plus offset). */
	readonly ring: Box;
	readonly viewport: { readonly height: number; readonly width: number };
}

/**
 * Reads the focused element in the page. It runs in the page, so it uses nothing outside itself.
 *
 * @returns The state; exempt and empty when nothing but the document has focus.
 */
function focusedRing(): FocusState {
	const active = document.activeElement;
	if (!active || active === document.body) {
		const none = { bottom: 0, left: 0, right: 0, top: 0 };
		return {
			bars: [],
			exempt: true,
			label: 'nothing',
			ring: none,
			viewport: { height: window.innerHeight, width: window.innerWidth },
		};
	}
	const box = active.getBoundingClientRect();
	const style = getComputedStyle(active);
	// Computed lengths are in px.
	const reach =
		style.outlineStyle === 'none'
			? 0
			: [style.outlineWidth, style.outlineOffset]
					.map((length) => Number(length.replace('px', '')))
					.reduce((sum, length) => sum + length, 0);
	return {
		bars: [...document.querySelectorAll('.wg-topbar, .wg-tabbar')].map((bar) => {
			const barBox = bar.getBoundingClientRect();
			return {
				bottom: barBox.height > 0 ? barBox.bottom : Number.NaN,
				contains: bar.contains(active),
				left: barBox.left,
				name: bar.className,
				right: barBox.right,
				top: barBox.top,
			};
		}),
		// The skip link shows itself above the top bar on purpose. The sidebar brand sits beside the
		// top bar in the same row: the ring may reach into it, but nothing is covered. The sidebar
		// toggle straddles the sidebar edge and is stacked above the top bar (`z-index`), so it is
		// never covered either.
		exempt: active.matches('.skip-link, .wg-sidebar__brand, .wg-sidebar__toggle'),
		label: `${active.tagName} "${active.textContent.trim()}"`,
		ring: {
			bottom: box.bottom + reach,
			left: box.left - reach,
			right: box.right + reach,
			top: box.top - reach,
		},
		viewport: { height: window.innerHeight, width: window.innerWidth },
	};
}

/**
 * Tabs forward and then back through the page and collects every focused element whose box, with
 * its focus ring, overlaps a sticky bar it is not part of (WCAG 2.4.11).
 *
 * @param page - The page.
 * @returns The elements that were hidden, each with the key press that focused it.
 */
async function focusHiddenUnderBars(page: Page): Promise<string[]> {
	const hidden: string[] = [];
	for (const key of ['Tab', 'Shift+Tab']) {
		for (let presses = 0; presses < FOCUS_PRESSES; presses += 1) {
			await page.keyboard.press(key);
			const state = await page.evaluate(focusedRing);
			const bars = state.exempt ? [] : state.bars;
			for (const bar of bars) {
				const overlaps =
					!bar.contains &&
					state.ring.top < bar.bottom &&
					state.ring.bottom > bar.top &&
					state.ring.left < bar.right &&
					state.ring.right > bar.left;
				if (overlaps) hidden.push(`${key}: ${state.label} under ${bar.name}`);
			}
		}
	}
	return hidden;
}

test('shows the shell with wordmark and title', async ({ page }) => {
	await page.goto('/');

	await expect(page).toHaveTitle('Übersicht – WEGweiser');
	// The side navigation (with its wordmark) is hidden on a phone; the phone wordmark lives in the top bar.
	await expect(page.locator('.wg-wordmark:visible').first()).toBeVisible();
	await expect(page.locator('html[lang="de"]')).toHaveCount(1);
	await expect(
		page.getByText('Hallo Erika, hier siehst du deine nächsten Aufgaben und deine Projekte.'),
	).toBeVisible();
});

test('navigation by keyboard opens the people page', async ({ page }) => {
	// Not the overview: its cards link to the tasks and projects of all tests, and on a phone those
	// come before the tab bar.
	await page.goto(SHORT_PAGE);

	await expect(page.getByRole('heading', { name: 'Seite nicht gefunden' })).toBeVisible();

	await tabTo(page, 'Personen');

	const outlineStyle = await page
		.locator(':focus')
		.evaluate((element) => getComputedStyle(element).outlineStyle);

	expect(outlineStyle).not.toBe('none');

	await page.keyboard.press('Enter');

	await expect(page).toHaveURL(/\/personen$/u);
	await expect(page.getByRole('heading', { level: 1, name: 'Personen' })).toBeVisible();
	await expect(
		page.getByRole('link', { exact: true, name: 'Personen' }).filter({ visible: true }),
	).toHaveAttribute('aria-current', 'page');
});

test('the collapsed sidebar survives a reload and shows labels on keyboard focus', async ({
	page,
}, testInfo) => {
	test.skip(testInfo.project.name !== 'desktop', 'The sidebar is a desktop layout.');

	await page.goto('/');
	const toggle = page.getByRole('button', { name: 'Seitenleiste' });
	await toggle.click();

	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await expect(page.locator('.wg-app[data-sidebar="collapsed"]')).toHaveCount(1);

	await page.reload();

	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await expect(page.locator('.wg-app[data-sidebar="collapsed"]')).toHaveCount(1);

	await tabTo(page, 'Übersicht');

	const width = await page
		.locator('.wg-sidebar__nav a[aria-current="page"] .wg-sidebar__text')
		.evaluate((element) => element.getBoundingClientRect().width);

	expect(width).toBeGreaterThan(1);

	// The focused link and its ring stay inside the viewport, so nothing of them is cut off.
	const state = await page.evaluate(focusedRing);

	expect(state.label).toBe('A "Übersicht"');
	expect(state.ring.left).toBeGreaterThanOrEqual(0);
	expect(state.ring.top).toBeGreaterThanOrEqual(0);
	expect(state.ring.right).toBeLessThanOrEqual(state.viewport.width);
	expect(state.ring.bottom).toBeLessThanOrEqual(state.viewport.height);
});

test('the tab bar sits at the bottom edge of the screen', async ({ page }, testInfo) => {
	test.skip(testInfo.project.name !== 'phone', 'The tab bar is a phone layout.');

	const tabBar = page.getByRole('navigation', { name: 'Hauptnavigation (schmal)' });
	const distanceToEdge = async (): Promise<number> =>
		tabBar.evaluate((element) => window.innerHeight - element.getBoundingClientRect().bottom);

	await page.goto(SHORT_PAGE);

	await expect(page.getByRole('heading', { name: 'Seite nicht gefunden' })).toBeVisible();
	await expect(tabBar).toBeVisible();

	expect(Math.abs(await distanceToEdge())).toBeLessThanOrEqual(1);

	// A short page stays short: the bar does not reach the edge by scrolling or `sticky` alone.
	const overflow = await page.evaluate(
		() => document.documentElement.scrollHeight - window.innerHeight,
	);

	expect(overflow).toBeLessThanOrEqual(0);

	// The footer ends where the tab bar starts, with no gap between them.
	const barBox = await tabBar.boundingBox();
	const footerBox = await page.getByRole('contentinfo').boundingBox();

	expect(
		Math.abs((barBox?.y ?? 0) - (footerBox?.y ?? 0) - (footerBox?.height ?? 0)),
	).toBeLessThanOrEqual(1);

	await page.goto('/einstellungen');

	await expect(page.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeVisible();
	await expect(tabBar).toBeVisible();

	expect(Math.abs(await distanceToEdge())).toBeLessThanOrEqual(1);
});

test('the footer of a short page sits at the bottom edge on a desktop', async ({
	page,
}, testInfo) => {
	test.skip(testInfo.project.name !== 'desktop', 'On a phone the tab bar is at the edge.');

	await page.goto(SHORT_PAGE);

	await expect(page.getByRole('heading', { name: 'Seite nicht gefunden' })).toBeVisible();

	const footer = page.getByRole('contentinfo');
	const distance = await footer.evaluate(
		(element) => window.innerHeight - element.getBoundingClientRect().bottom,
	);

	expect(Math.abs(distance)).toBeLessThanOrEqual(1);
});

test('focus stays clear of the sticky bars on a phone', async ({ page }, testInfo) => {
	test.skip(testInfo.project.name !== 'phone', 'The tab bar is a phone layout.');

	await page.goto('/einstellungen');

	await expect(page.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeVisible();

	expect(await focusHiddenUnderBars(page)).toStrictEqual([]);
});

test('focus stays clear of the top bar on a desktop', async ({ page }, testInfo) => {
	test.skip(testInfo.project.name !== 'desktop', 'The sidebar is a desktop layout.');

	await page.goto('/personen');

	await expect(page.getByRole('heading', { level: 1, name: 'Personen' })).toBeVisible();

	expect(await focusHiddenUnderBars(page)).toStrictEqual([]);
});

test('the top bar keeps its height with large text on the narrowest phone', async ({
	page,
}, testInfo) => {
	test.skip(testInfo.project.name !== 'phone', 'The narrow layout is a phone layout.');

	// The scroll padding in `styles.css` assumes the top bar is exactly `--topbar-h` high: a bar that
	// wraps would outgrow it and hide the focused element again.
	await page.setViewportSize({ height: 568, width: 320 });
	await page.goto('/');
	await page.getByRole('button', { name: 'Große Schrift' }).click();

	await expect(page.locator('html[data-textsize="large"]')).toHaveCount(1);

	const { actual, expected } = await page.evaluate(() => ({
		actual: document.querySelector('.wg-topbar')?.getBoundingClientRect().height,
		expected: Number(
			getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').replace('px', ''),
		),
	}));

	expect(actual).toBe(expected);
});

test('the settings page names the signed-in person on a phone', async ({ page }, testInfo) => {
	test.skip(testInfo.project.name !== 'phone', 'The account block is a phone layout.');

	await page.goto('/einstellungen');

	await expect(page.getByText(`Angemeldet als ${FIRST_ADMIN.name}`)).toBeVisible();
	// No click: signing out would end the shared admin's session for the tests beside it.
	await expect(page.getByRole('button', { name: 'Abmelden' })).toBeVisible();
});

test.describe('signed out', () => {
	test.use({ storageState: SIGNED_OUT });

	// The server answers a deep link with the app, not with JSON: the app's sign-in page shows.
	test('reload on a deep link returns the app @smoke', async ({ page }) => {
		await page.goto('/einstellungen');
		const response = await page.reload();

		expect(response?.headers()['content-type']).toContain('text/html');

		await expect(page).toHaveURL(/\/anmelden\?ziel=%2Feinstellungen$/u);
		await expect(page.getByRole('heading', { level: 1, name: 'Anmelden' })).toBeVisible();
	});
});

test('unknown page shows not found', async ({ page }) => {
	await page.goto('/gibt-es-nicht');

	await expect(page.getByRole('heading', { name: 'Seite nicht gefunden' })).toBeVisible();
});

test('skip link is the first tab stop and focus is visible', async ({ page }) => {
	await page.goto('/');

	// The shell renders once the app knows the session: a Tab before that finds no tab stop.
	await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();

	await page.keyboard.press('Tab');
	const focused = page.locator(':focus');

	await expect(focused).toHaveText('Zum Inhalt springen');

	const outlineStyle = await focused.evaluate((element) => getComputedStyle(element).outlineStyle);

	expect(outlineStyle).not.toBe('none');
});

test('skip link keeps the page and moves focus to the content', async ({ page }) => {
	await page.goto('/einstellungen');

	await expect(page.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeVisible();

	await page.keyboard.press('Tab');
	await page.keyboard.press('Enter');

	await expect(page).toHaveURL(/\/einstellungen$/u);
	await expect(page.locator('main#main')).toBeFocused();

	const outlineStyle = await page
		.locator('main#main')
		.evaluate((element) => getComputedStyle(element).outlineStyle);

	expect(outlineStyle).not.toBe('none');
});
