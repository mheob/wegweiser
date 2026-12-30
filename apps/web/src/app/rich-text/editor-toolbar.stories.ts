import { expect, fn } from 'storybook/test';

import type { Tool } from '#/rich-text/editor-setup';
import { EditorToolbarComponent } from '#/rich-text/editor-toolbar';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	args: { chosen: fn<(tool: Tool) => void>(), pressed: new Set<Tool>(['heading2', 'bold']) },
	component: EditorToolbarComponent,
	title: 'Rich text/Editor toolbar',
});

export const Pressed = meta.story({
	async play({ args, canvas, userEvent }) {
		await expect(canvas.getByRole('toolbar', { name: t('editor.toolbar.label') })).toBeVisible();
		const bold = canvas.getByRole('button', { name: t('editor.tool.bold') });
		await expect(bold).toHaveAttribute('aria-pressed', 'true');

		await userEvent.click(bold);
		await expect(args.chosen).toHaveBeenCalledWith('bold');
	},
});

export const Keyboard = meta.story({
	async play({ canvas, userEvent }) {
		await userEvent.tab();
		await expect(canvas.getByRole('button', { name: t('editor.tool.paragraph') })).toHaveFocus();
		await userEvent.keyboard('{End}');
		await expect(canvas.getByRole('button', { name: t('editor.tool.codeBlock') })).toHaveFocus();
		// One tab stop: the next `Tab` leaves the toolbar.
		await userEvent.tab();
		await expect(document.body).toHaveFocus();
	},
});

export const Narrow = meta.story({
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play() {
		const page = document.documentElement;
		await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
	},
});

/* In code there is no link: the button stays reachable and says so. */
export const InCode = meta.story({
	args: { pressed: new Set<Tool>(['codeBlock']), unavailable: new Set<Tool>(['link']) },
	async play({ args, canvas, userEvent }) {
		const link = canvas.getByRole('button', { name: t('editor.tool.link') });
		await expect(link).toHaveAttribute('aria-disabled', 'true');

		await userEvent.click(link);
		await expect(args.chosen).not.toHaveBeenCalled();
	},
});
