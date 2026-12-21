import { provideRouter } from '@angular/router';
/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';

import { InfoHint } from '#/help/info-hint';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** The smallest height and width of a control (`docs/agents/ui.md`, the token `--touch-min`). */
const MIN_TARGET_PX = 44;

/** 320 x 568: the viewport of the Vitest addon resizes the page to it. */
const NARROW = { viewport: { isRotated: false, value: 'mobile1' } };

const meta = preview.meta({
	component: InfoHint,
	decorators: [
		applicationConfig({ providers: [provideRouter([{ children: [], path: '**' }])] }),
		moduleMetadata({ imports: [InfoHint] }),
	],
	render: () => ({
		template: `
			<div class="wg-heading-row">
				<h2 class="wg-title">Passkey</h2>
				<app-info-hint hint="passkey" />
			</div>
			<div class="wg-heading-row">
				<label class="wg-label" for="code">Code</label>
				<app-info-hint hint="authenticatorCode" />
			</div>
			<input id="code" class="wg-input" />
		`,
	}),
	title: 'Help/Info hint',
});

const passkeyName = (): string => t('help.hint.passkey.label');
const codeName = (): string => t('help.hint.authenticatorCode.label');

/** Closed: the text is hidden and the button says what it explains. */
export const Closed = meta.story({
	async play({ canvas }) {
		const button = canvas.getByRole('button', { name: passkeyName() });
		await expect(button).toHaveAttribute('aria-expanded', 'false');
		await expect(canvas.queryByText(t('help.hint.passkey.text'))).not.toBeVisible();
	},
});

/** The button opens the popover with the text and the link to the guide. */
export const Opens = meta.story({
	async play({ canvas }) {
		const button = canvas.getByRole('button', { name: passkeyName() });
		await userEvent.click(button);
		await expect(button).toHaveAttribute('aria-expanded', 'true');
		await expect(canvas.getByText(t('help.hint.passkey.text'))).toBeVisible();
		await expect(button.getAttribute('aria-controls')).toBe(
			canvas.getByRole('group', { name: passkeyName() }).id,
		);
		await expect(
			canvas.getAllByRole('link', { name: t('help.hint.guideLink') })[0],
		).toHaveAttribute('href', expect.stringMatching(/\/hilfe\/sign-in-passkey$/u));
	},
});

/** Enter and Space open it from the keyboard, and Escape closes it and returns focus to the button. */
export const KeyboardAndEscape = meta.story({
	async play({ canvas }) {
		const button = canvas.getByRole('button', { name: passkeyName() });
		button.focus();
		await userEvent.keyboard('{Enter}');
		await expect(button).toHaveAttribute('aria-expanded', 'true');
		await userEvent.keyboard('{Escape}');
		await expect(button).toHaveAttribute('aria-expanded', 'false');
		await expect(button).toHaveFocus();
		await userEvent.keyboard(' ');
		await expect(button).toHaveAttribute('aria-expanded', 'true');
	},
});

/** The close button closes it and returns focus to the info button. */
export const CloseButton = meta.story({
	async play({ canvas }) {
		const button = canvas.getByRole('button', { name: passkeyName() });
		await userEvent.click(button);
		await userEvent.click(canvas.getAllByRole('button', { name: t('help.hint.close') })[0]);
		await expect(button).toHaveAttribute('aria-expanded', 'false');
		await expect(button).toHaveFocus();
	},
});

/** A click outside closes it and leaves focus where the click put it. */
export const ClickOutside = meta.story({
	async play({ canvas }) {
		const button = canvas.getByRole('button', { name: passkeyName() });
		await userEvent.click(button);
		const field = canvas.getByRole('textbox');
		await userEvent.click(field);
		await expect(button).toHaveAttribute('aria-expanded', 'false');
		await expect(field).toHaveFocus();
	},
});

/** Opening a second hint closes the first. */
export const OneAtATime = meta.story({
	async play({ canvas }) {
		const first = canvas.getByRole('button', { name: passkeyName() });
		const second = canvas.getByRole('button', { name: codeName() });
		await userEvent.click(first);
		await userEvent.click(second);
		await expect(first).toHaveAttribute('aria-expanded', 'false');
		await expect(second).toHaveAttribute('aria-expanded', 'true');
	},
});

/** A phone with the large text: the popover becomes a sheet that stays on screen, targets keep 44 px. */
export const NarrowLargeText = meta.story({
	beforeEach() {
		document.documentElement.dataset['textsize'] = 'large';
		return () => {
			delete document.documentElement.dataset['textsize'];
		};
	},
	globals: NARROW,
	async play({ canvas }) {
		const button = canvas.getByRole('button', { name: passkeyName() });
		await userEvent.click(button);
		const popover = canvas.getByRole('group', { name: passkeyName() });
		await waitFor(async () => expect(popover).toBeVisible());
		const box = popover.getBoundingClientRect();
		await expect([box.left >= 0, box.right <= window.innerWidth]).toStrictEqual([true, true]);
		await expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
		const target = button.getBoundingClientRect();
		await expect(Math.min(target.height, target.width)).toBeGreaterThanOrEqual(MIN_TARGET_PX);
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
	},
});
