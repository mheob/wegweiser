/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { expect, fn, waitFor, within } from 'storybook/test';

import type { Tool } from '#/rich-text/editor-setup';
import { EditorToolbarComponent } from '#/rich-text/editor-toolbar';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	args: { chosen: fn<(tool: Tool) => void>(), pressed: new Set<Tool>(['heading', 'bold']) },
	component: EditorToolbarComponent,
	title: 'Rich text/Editor toolbar',
});

function styleName(tool: 'paragraph' | 'heading'): string {
	return t('editor.style.label', { style: t(`editor.tool.${tool}`) });
}

/**
 * @param toolbar - The toolbar.
 * @returns How many rows its buttons stand in.
 */
function rows(toolbar: HTMLElement): number {
	const buttons = [...toolbar.querySelectorAll<HTMLElement>(':scope > button:not([hidden])')];
	return new Set(buttons.map((element) => element.offsetTop)).size;
}

/**
 * @param canvasElement - The story.
 * @param tool - A button of the row.
 * @returns It.
 */
function button(canvasElement: HTMLElement, tool: Tool): HTMLElement {
	return within(canvasElement).getByRole('button', { name: t(`editor.tool.${tool}`) });
}

export const Pressed = meta.story({
	async play({ args, canvas, canvasElement, userEvent }) {
		await expect(canvas.getByRole('toolbar', { name: t('editor.toolbar.label') })).toBeVisible();
		await expect(button(canvasElement, 'bold')).toHaveAttribute('aria-pressed', 'true');
		// Everything fits here.
		await expect(canvas.queryByRole('button', { name: t('editor.toolbar.more') })).toBeNull();

		await userEvent.click(button(canvasElement, 'bold'));
		await expect(args.chosen).toHaveBeenCalledWith('bold');
		await userEvent.click(button(canvasElement, 'clear'));
		await expect(args.chosen).toHaveBeenCalledWith('clear');
	},
});

/**
 * @param canvasElement - The story, with its style menu just opened.
 */
async function expectHeadingChosen(canvasElement: HTMLElement): Promise<void> {
	const menu = within(canvasElement).getByRole('menu', { name: t('editor.style.menu') });
	const heading = within(menu).getByRole('menuitemradio', { name: t('editor.tool.heading') });
	await expect(heading).toHaveFocus();
	await expect(heading).toHaveAttribute('aria-checked', 'true');
}

/* The open menu of the text styles. */
export const StyleMenu = meta.story({
	async play({ args, canvas, canvasElement, userEvent }) {
		const trigger = canvas.getByRole('button', { name: styleName('heading') });
		await userEvent.click(trigger);
		await expectHeadingChosen(canvasElement);

		await userEvent.keyboard('{Escape}');
		await expect(trigger).toHaveFocus();
		await expect(canvas.queryByRole('menu')).toBeNull();

		await userEvent.keyboard('{Enter}{ArrowDown}{Enter}');
		await expect(args.chosen).toHaveBeenCalledWith('paragraph');
		// Open again, for the accessibility check.
		await userEvent.click(trigger);
	},
});

export const Keyboard = meta.story({
	async play({ canvas, canvasElement, userEvent }) {
		await userEvent.tab();
		await expect(canvas.getByRole('button', { name: styleName('heading') })).toHaveFocus();
		await userEvent.keyboard('{End}');
		await expect(button(canvasElement, 'clear')).toHaveFocus();
		// One tab stop: the next `Tab` leaves the toolbar.
		await userEvent.tab();
		await expect(document.body).toHaveFocus();
	},
});

/**
 * Nothing scrolls sideways, and the buttons stand in one row.
 *
 * @param canvasElement - The story.
 */
async function expectOneRow(canvasElement: HTMLElement): Promise<void> {
	const page = document.documentElement;
	await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
	await expect(rows(within(canvasElement).getByRole('toolbar'))).toBe(1);
}

/**
 * @param canvasElement - The story, with its menu of more buttons just opened from the keyboard.
 */
async function expectClearFocused(canvasElement: HTMLElement): Promise<void> {
	const menu = within(canvasElement).getByRole('menu', { name: t('editor.toolbar.more') });
	const clear = within(menu).getByRole('menuitem', { name: t('editor.tool.clear') });
	await expect(clear).toHaveFocus();
}

/* One row: what does not fit is in the menu at its end. */
export const Narrow = meta.story({
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ args, canvas, canvasElement, userEvent }) {
		const more = await canvas.findByRole('button', { name: t('editor.toolbar.more') });
		await expectOneRow(canvasElement);

		// The menu is the last stop of the row.
		await userEvent.tab();
		await userEvent.keyboard('{End}{ArrowUp}');
		await expectClearFocused(canvasElement);
		await userEvent.keyboard('{Enter}');
		await expect(args.chosen).toHaveBeenCalledWith('clear');
		await expect(more).toHaveFocus();

		// Open again, for the accessibility check.
		await userEvent.click(more);
		await expectOneRow(canvasElement);
	},
});

/**
 * @param canvasElement - The story, made narrow while the last button had the focus.
 * @returns The button of the menu.
 */
async function expectNarrowed(canvasElement: HTMLElement): Promise<HTMLElement> {
	const canvas = within(canvasElement);
	const more = await canvas.findByRole('button', { name: t('editor.toolbar.more') });
	await expect(more).toHaveFocus();
	const toolbar = canvas.getByRole('toolbar');
	await waitFor(async () => {
		await expect(toolbar.scrollWidth).toBeLessThanOrEqual(toolbar.clientWidth);
	});
	await expect(rows(toolbar)).toBe(1);
	return more;
}

/** @param canvasElement - The story, made wide again while its menu was open. */
async function expectWidened(canvasElement: HTMLElement): Promise<void> {
	const canvas = within(canvasElement);
	await waitFor(async () => {
		await expect(canvas.queryByRole('button', { name: t('editor.toolbar.more') })).toBeNull();
	});
	await expect(canvas.queryByRole('menu')).toBeNull();
	await expect(button(canvasElement, 'clear')).toHaveFocus();
}

/* The row follows its width, and the focus does not get lost on a button that goes. */
export const Resized = meta.story({
	async play({ canvas, canvasElement, userEvent }) {
		await userEvent.tab();
		await userEvent.keyboard('{End}');

		canvasElement.style.width = '16rem';
		await userEvent.click(await expectNarrowed(canvasElement));
		const bold = canvas.getByRole('menuitemcheckbox', { name: t('editor.tool.bold') });
		await expect(bold).toHaveAttribute('aria-checked', 'true');

		canvasElement.style.width = '';
		await expectWidened(canvasElement);
	},
});

/* In code there is no link: the button stays reachable and says so. */
export const InCode = meta.story({
	args: { pressed: new Set<Tool>(['codeBlock']), unavailable: new Set<Tool>(['link']) },
	async play({ args, canvasElement, userEvent }) {
		await expect(button(canvasElement, 'link')).toHaveAttribute('aria-disabled', 'true');

		await userEvent.click(button(canvasElement, 'link'));
		await expect(args.chosen).not.toHaveBeenCalled();
	},
});
