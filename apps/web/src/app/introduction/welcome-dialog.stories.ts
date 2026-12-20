import { provideRouter } from '@angular/router';
/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { applicationConfig } from '@storybook/angular-vite';
import { introductionSteps } from '@wegweiser/shared';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import { WelcomeDialog } from '#/introduction/welcome-dialog';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** The smallest height and width of a control (`docs/agents/ui.md`, the token `--touch-min`). */
const MIN_TARGET_PX = 44;

/** 320 x 568: the viewport of the Vitest addon resizes the page to it. */
const NARROW = { viewport: { isRotated: false, value: 'mobile1' } };

const BOARD_STEPS = introductionSteps(['amounts.read']);
const ADMIN_STEPS = introductionSteps(['users.manage', 'projects.create']);

const meta = preview.meta({
	// oxlint-disable-next-line typescript/strict-void-return -- Storybook binds the spy as output handler
	args: { closed: fn(), steps: BOARD_STEPS },
	component: WelcomeDialog,
	decorators: [applicationConfig({ providers: [provideRouter([])] })],
	title: 'Introduction/Welcome dialog',
});

/**
 * @param current - The step number shown.
 * @param total - The number of steps.
 * @returns The progress line in the language of the story.
 */
function progress(current: number, total: number): string {
	return t('welcome.progress', { current, total });
}

/**
 * Presses "Weiter" the given number of times, one press after the other.
 *
 * @param dialog - The dialog element.
 * @param times - How often to press.
 * @returns When the last press is done.
 */
async function pressNext(dialog: HTMLElement, times: number): Promise<void> {
	await userEvent.click(within(dialog).getByRole('button', { name: t('welcome.next') }));
	if (times > 1) await pressNext(dialog, times - 1);
}

/** A board member's four steps, from the first to the last. */
export const BoardSteps = meta.story({
	async play({ canvas }) {
		const dialog = within(await canvas.findByRole('dialog', { name: t('welcome.title') }));
		await expect(dialog.getByText(progress(1, 4))).toBeVisible();
		await expect(dialog.getByText(t('welcome.step.purpose.title'))).toBeVisible();
		await expect(dialog.queryByRole('button', { name: t('welcome.back') })).toBeNull();

		await userEvent.click(dialog.getByRole('button', { name: t('welcome.next') }));
		await expect(dialog.getByText(progress(2, 4))).toBeVisible();
		await expect(dialog.getByText(t('welcome.step.navigation.title'))).toBeVisible();
		await expect(dialog.getByRole('button', { name: t('welcome.back') })).toBeVisible();

		await userEvent.click(dialog.getByRole('button', { name: t('welcome.back') }));
		await expect(dialog.getByText(progress(1, 4))).toBeVisible();
	},
});

/** The last step says "Fertig", offers no skipping and has no invite step for a board member. */
export const LastStep = meta.story({
	async play({ args, canvas }) {
		const element = await canvas.findByRole('dialog', { name: t('welcome.title') });
		const dialog = within(element);
		await pressNext(element, 3);
		await expect(dialog.getByText(progress(4, 4))).toBeVisible();
		await expect(dialog.queryByRole('button', { name: t('welcome.skip') })).toBeNull();
		await expect(dialog.queryByText(t('welcome.step.invite.title'))).toBeNull();
		await expect(args.closed).not.toHaveBeenCalled();

		await userEvent.click(dialog.getByRole('button', { name: t('welcome.done') }));
		await waitFor(async () => expect(args.closed).toHaveBeenCalledOnce());
	},
});

/** An admin sees the invite step as the fifth. */
export const AdminSteps = meta.story({
	args: { steps: ADMIN_STEPS },
	async play({ canvas }) {
		const element = await canvas.findByRole('dialog', { name: t('welcome.title') });
		const dialog = within(element);
		await expect(dialog.getByText(progress(1, 5))).toBeVisible();
		await pressNext(element, 4);
		await expect(dialog.getByText(progress(5, 5))).toBeVisible();
		await expect(dialog.getByText(t('welcome.step.invite.title'))).toBeVisible();
		await expect(dialog.getByRole('link', { name: t('welcome.guideLink') })).toBeVisible();
	},
});

/**
 * Skipping reports the close once. Escape is covered in Playwright (`e2e/tests/introduction.spec.ts`):
 * a synthetic key press does not make the browser cancel a modal dialog.
 */
export const SkipCloses = meta.story({
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog', { name: t('welcome.title') }));
		await userEvent.click(dialog.getByRole('button', { name: t('welcome.skip') }));
		await waitFor(async () => expect(args.closed).toHaveBeenCalledOnce());
	},
});

/** The dialog is modal, so the page behind it is inert, and focus starts on the primary button. */
export const ModalWithInitialFocus = meta.story({
	async play({ canvas }) {
		const dialog = await canvas.findByRole('dialog', { name: t('welcome.title') });
		await expect(dialog.matches(':modal')).toBe(true);
		await waitFor(async () =>
			expect(within(dialog).getByRole('button', { name: t('welcome.next') })).toHaveFocus(),
		);
		await userEvent.click(within(dialog).getByRole('button', { name: t('welcome.next') }));
		await expect(within(dialog).getByRole('button', { name: t('welcome.next') })).toHaveFocus();
	},
});

/** The step with a guide links to it. */
export const GuideLink = meta.story({
	async play({ canvas }) {
		const element = await canvas.findByRole('dialog', { name: t('welcome.title') });
		const dialog = within(element);
		await pressNext(element, 3);
		await expect(dialog.getByRole('link', { name: t('welcome.guideLink') })).toHaveAttribute(
			'href',
			expect.stringMatching(/\/hilfe\/settings-appearance$/u),
		);
	},
});

/** The link to a guide reports the close at once, before the page it opens destroys the dialog. */
export const GuideLinkCloses = meta.story({
	decorators: [applicationConfig({ providers: [provideRouter([{ children: [], path: '**' }])] })],
	async play({ args, canvas }) {
		const element = await canvas.findByRole('dialog', { name: t('welcome.title') });
		await pressNext(element, 3);
		await userEvent.click(within(element).getByRole('link', { name: t('welcome.guideLink') }));
		await expect(args.closed).toHaveBeenCalledOnce();
	},
});

/** A phone with the large text: the buttons stay in view and keep their 44 px. */
export const NarrowLargeText = meta.story({
	args: { steps: ADMIN_STEPS },
	beforeEach() {
		document.documentElement.dataset['textsize'] = 'large';
		return () => {
			delete document.documentElement.dataset['textsize'];
		};
	},
	globals: NARROW,
	async play({ canvas }) {
		const dialog = await canvas.findByRole('dialog', { name: t('welcome.title') });
		const buttons = within(dialog).getAllByRole('button');
		await expect(buttons.length).toBeGreaterThanOrEqual(2);
		const boxes = buttons.map((button) => button.getBoundingClientRect());
		await expect(Math.min(...boxes.map((box) => box.height))).toBeGreaterThanOrEqual(MIN_TARGET_PX);
		await expect(Math.max(...boxes.map((box) => box.bottom))).toBeLessThanOrEqual(
			window.innerHeight,
		);
		await expect(Math.max(...boxes.map((box) => box.right))).toBeLessThanOrEqual(window.innerWidth);
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
	},
});
