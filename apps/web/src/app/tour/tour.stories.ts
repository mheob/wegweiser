/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { inject, provideAppInitializer, signal } from '@angular/core';
import { provideRouter, Router, withHashLocation } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { tourStepTitleKey, type TourStepId } from '@wegweiser/shared';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { AppVersion } from '#/api/app-version';
import { WegIdentity } from '#/api/weg-identity';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { OverviewPage } from '#/pages/overview-page';
import { SettingsPage } from '#/settings/settings-page';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { provideNotificationSettings } from '#/settings/testing/fake-notification-settings';
import { MemoryStorage } from '#/settings/testing/memory-storage';
import { Shell } from '#/shell/shell';
import { IntroductionApi } from '#/tour/introduction-api';
import { StubIntroductionApi } from '#/tour/testing/stub-introduction-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** 320 x 568: the viewport of the Vitest addon resizes the page to it. */
const NARROW = { viewport: { isRotated: false, value: 'mobile1' } };

/** The tour's code loads on first need: give it time. */
const LOAD_MS = 5000;

const pages = [
	{ component: OverviewPage, path: '' },
	{ component: SettingsPage, path: 'einstellungen' },
	{ children: [], path: '**' },
];

const ROUTER = provideRouter(pages, withHashLocation());

const UNSEEN = { ...BOARD_ME, introductionVersion: 0 };
const UNSEEN_ADMIN = { ...ADMIN_ME, introductionVersion: 0 };

const meta = preview.meta({
	component: Shell,
	decorators: [
		applicationConfig({
			providers: [
				ROUTER,
				provideAppInitializer(async () => inject(Router).navigateByUrl('/')),
				{ provide: AppVersion, useValue: { version: signal('abc1234') } },
				{
					provide: WegIdentity,
					useValue: {
						identity: signal({
							address: 'Musterstraße 1, 12345 Musterstadt',
							contactEmail: 'beirat@example.org',
						}),
					},
				},
				provideFakeSession(UNSEEN),
				provideNotificationSettings(),
				{ provide: IntroductionApi, useClass: StubIntroductionApi },
				{ provide: SETTINGS_STORAGE, useClass: MemoryStorage },
			],
		}),
	],
	parameters: { layout: 'fullscreen' },
	title: 'Tour/Guided tour',
});

/**
 * @param step - The id of the step.
 * @returns The tour's dialog, named by the step's title.
 */
async function stepDialog(step: TourStepId): Promise<HTMLElement> {
	return within(document.body).findByRole(
		'dialog',
		{ name: t(tourStepTitleKey(step)) },
		{ timeout: LOAD_MS },
	);
}

/**
 * @param dialog - The tour's dialog.
 * @param name - The key of a button's text.
 * @returns The button.
 */
function button(dialog: HTMLElement, name: Parameters<typeof t>[0]): HTMLElement {
	return within(dialog).getByRole('button', { name: t(name) });
}

/**
 * @param a - One element.
 * @param b - Another.
 * @returns Whether their boxes overlap.
 */
function overlap(a: Element, b: Element): boolean {
	const x = a.getBoundingClientRect();
	const y = b.getBoundingClientRect();
	return x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom;
}

/** @returns The ring around the element of the current step. */
function ring(): Element {
	const found = document.querySelector('.tour-ring');
	if (found === null) throw new Error('The tour has no ring');
	return found;
}

/**
 * Presses "Weiter" and waits for each step in turn.
 *
 * @param dialog - The dialog of the current step.
 * @param steps - The ids of the steps still to visit.
 * @returns The dialog of the last step.
 */
async function walk(dialog: HTMLElement, steps: readonly TourStepId[]): Promise<HTMLElement> {
	if (steps.length === 0) return dialog;
	const [step, ...rest] = steps;
	await userEvent.click(button(dialog, 'tour.next'));
	return walk(await stepDialog(step), rest);
}

/** The tour opens on a step without an element: focus is on its title, the page behind stays usable. */
export const FirstStep = meta.story({
	async play({ canvas }) {
		const dialog = await stepDialog('purpose');
		await expect(dialog.matches(':modal')).toBe(false);
		await expect(
			within(dialog).getByText(t('tour.progress', { current: 1, total: 5 })),
		).toBeVisible();
		await expect(within(dialog).getByRole('heading')).toHaveFocus();
		await expect(within(dialog).queryByRole('button', { name: t('tour.back') })).toBeNull();
		// The page behind is neither inert nor hidden from a screen reader.
		await expect(canvas.getByRole('navigation', { name: t('shell.navLabel') })).toBeVisible();
	},
});

/** "Weiter" highlights the navigation and moves focus with it; "Zurück" goes back. */
export const NavigationStep = meta.story({
	globals: { viewport: { isRotated: false, value: 'desktop' } },
	async play({ canvas }) {
		const first = await stepDialog('purpose');
		await userEvent.click(button(first, 'tour.next'));
		const dialog = await stepDialog('navigation');
		await waitFor(async () => expect(within(dialog).getByRole('heading')).toHaveFocus());
		const nav = canvas.getByRole('navigation', { name: t('shell.navLabel') });
		await expect(overlap(ring(), nav)).toBe(true);
		await expect(
			within(dialog).getByText(t('tour.progress', { current: 2, total: 5 })),
		).toBeVisible();

		await userEvent.click(button(dialog, 'tour.back'));
		await stepDialog('purpose');
	},
});

/** Escape ends the tour from anywhere, and focus goes to the main content. */
export const EscapeEnds = meta.story({
	async play({ canvas, canvasElement }) {
		await stepDialog('purpose');
		await userEvent.keyboard('{Escape}');
		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		await waitFor(async () => expect(canvasElement.querySelector('main')).toHaveFocus());
	},
});

/** "Überspringen" ends the tour too. */
export const SkipEnds = meta.story({
	async play({ canvas }) {
		const dialog = await stepDialog('purpose');
		await userEvent.click(button(dialog, 'tour.skip'));
		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
	},
});

/** An admin gets a sixth step on the people entry; the last step says "Fertig" and links to its guide. */
export const AdminSteps = meta.story({
	decorators: [applicationConfig({ providers: [provideFakeSession(UNSEEN_ADMIN)] })],
	globals: { viewport: { isRotated: false, value: 'desktop' } },
	async play({ canvas }) {
		const first = await stepDialog('purpose');
		await expect(
			within(first).getByText(t('tour.progress', { current: 1, total: 6 })),
		).toBeVisible();
		const dialog = await walk(first, ['navigation', 'help', 'settings', 'projects', 'people']);
		await expect(within(dialog).getByRole('link', { name: t('tour.guideLink') })).toBeVisible();
		await expect(within(dialog).queryByRole('button', { name: t('tour.skip') })).toBeNull();
		const people = canvas.getAllByRole('link', { name: t('shell.nav.people') })[0];
		await expect(overlap(ring(), people as Element)).toBe(true);

		await userEvent.click(button(dialog, 'tour.done'));
		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
	},
});

/** On a phone the navigation is the tab bar; the sheet moves to the top so it does not cover it. */
export const NarrowNavigation = meta.story({
	globals: NARROW,
	async play({ canvas }) {
		const first = await stepDialog('purpose');
		await userEvent.click(button(first, 'tour.next'));
		const dialog = await stepDialog('navigation');
		const tabbar = canvas.getByRole('navigation', { name: t('shell.tabbarLabel') });
		await expect(overlap(ring(), tabbar)).toBe(true);
		await expect(overlap(dialog, tabbar)).toBe(false);
		await expect(dialog.getBoundingClientRect().top).toBeLessThanOrEqual(1);
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
	},
});

/** The large text keeps the buttons in view. */
export const NarrowLargeText = meta.story({
	beforeEach() {
		document.documentElement.dataset['textsize'] = 'large';
		return () => {
			delete document.documentElement.dataset['textsize'];
		};
	},
	globals: NARROW,
	async play() {
		const dialog = await stepDialog('purpose');
		const boxes = within(dialog)
			.getAllByRole('button')
			.map((control) => control.getBoundingClientRect());
		await expect(Math.max(...boxes.map((box) => box.bottom))).toBeLessThanOrEqual(
			window.innerHeight,
		);
		await expect(Math.max(...boxes.map((box) => box.right))).toBeLessThanOrEqual(window.innerWidth);
	},
});
