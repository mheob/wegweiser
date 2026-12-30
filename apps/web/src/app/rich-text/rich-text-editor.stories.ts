/* oxlint-disable typescript/prefer-readonly-parameter-types -- story data is mutable */
import type { RichText } from '@wegweiser/shared';
import { expect, fn } from 'storybook/test';

import { RichTextEditorComponent } from '#/rich-text/rich-text-editor';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const FILLED: RichText = {
	content: [
		{ attrs: { level: 1 }, content: [{ text: 'Dachrinne', type: 'text' }], type: 'heading' },
		{ attrs: { level: 2 }, content: [{ text: 'Angebote', type: 'text' }], type: 'heading' },
		{ attrs: { level: 3 }, content: [{ text: 'Termin', type: 'text' }], type: 'heading' },
		{
			content: [
				{ text: 'Bitte ', type: 'text' },
				{ marks: [{ type: 'bold' }], text: 'bis Freitag', type: 'text' },
				{ text: ' prüfen: ', type: 'text' },
				{ marks: [{ type: 'code' }], text: 'Code', type: 'text' },
				{ type: 'hardBreak' },
				{
					marks: [{ attrs: { href: 'https://example.org/angebote' }, type: 'link' }],
					text: 'https://example.org/angebote',
					type: 'text',
				},
			],
			type: 'paragraph',
		},
		{
			content: [
				{
					content: [{ content: [{ text: 'Angebot holen', type: 'text' }], type: 'paragraph' }],
					type: 'listItem',
				},
			],
			type: 'bulletList',
		},
		{
			content: [{ content: [{ text: 'Laut Protokoll', type: 'text' }], type: 'paragraph' }],
			type: 'blockquote',
		},
		{ content: [{ text: 'Zeile eins\nZeile zwei', type: 'text' }], type: 'codeBlock' },
	],
	type: 'doc',
};

const meta = preview.meta({
	args: {
		changed: fn<(value: RichText | null) => void>(),
		label: 'Beschreibung',
		left: fn<() => void>(),
		submitted: fn<() => void>(),
		value: null,
	},
	component: RichTextEditorComponent,
	title: 'Rich text/Editor',
});

export const Empty = meta.story({
	async play({ args, canvas, userEvent }) {
		const textbox = canvas.getByRole('textbox', { name: 'Beschreibung' });
		await userEvent.click(textbox);
		await userEvent.keyboard('Dachrinne');

		await expect(textbox).toHaveTextContent('Dachrinne');
		await expect(args.changed).toHaveBeenLastCalledWith({
			content: [{ content: [{ text: 'Dachrinne', type: 'text' }], type: 'paragraph' }],
			type: 'doc',
		});

		await userEvent.keyboard('{Escape}');
		await expect(args.left).toHaveBeenCalledOnce();
	},
});

export const Filled = meta.story({
	args: { value: FILLED },
	async play({ canvas }) {
		await expect(canvas.getByRole('textbox')).toHaveTextContent('Angebot holen');
	},
});

export const Invalid = meta.story({
	args: { invalid: true, value: FILLED },
	async play({ canvas }) {
		await expect(canvas.getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');
	},
});

/* The link form, after an address it refuses. */
export const LinkRefused = meta.story({
	async play({ canvas, userEvent }) {
		await userEvent.click(canvas.getByRole('button', { name: t('editor.tool.link') }));
		const address = await canvas.findByRole('textbox', { name: t('editor.link.address') });
		await expect(address).toHaveFocus();
		await userEvent.keyboard('ftp://example.org{Enter}');

		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('editor.link.refused'));
	},
});

/* The keys and the toolbar wrap: nothing scrolls sideways. */
export const Narrow = meta.story({
	args: { value: FILLED },
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas, userEvent }) {
		await userEvent.click(canvas.getByText(t('editor.shortcuts.title')));
		const page = document.documentElement;
		await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
	},
});
