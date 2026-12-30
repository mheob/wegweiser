/* oxlint-disable typescript/prefer-readonly-parameter-types -- story data is mutable */
import type { RichText } from '@wegweiser/shared';
import { expect } from 'storybook/test';

import { RichTextViewComponent } from '#/rich-text/rich-text-view';
import preview from '#storybook/preview';

const HREF = 'https://example.org/angebote/dachrinne';

const EVERYTHING: RichText = {
	content: [
		{ attrs: { level: 1 }, content: [{ text: 'Dachrinne', type: 'text' }], type: 'heading' },
		{
			content: [
				{ text: 'Bitte ', type: 'text' },
				{ marks: [{ type: 'bold' }], text: 'bis Freitag', type: 'text' },
				{ text: ' prüfen: ', type: 'text' },
				{ marks: [{ type: 'italic' }], text: 'kursiv', type: 'text' },
				{ text: ', ', type: 'text' },
				{ marks: [{ type: 'underline' }], text: 'unterstrichen', type: 'text' },
				{ text: ', ', type: 'text' },
				{ marks: [{ type: 'strike' }], text: 'gestrichen', type: 'text' },
				{ text: ', ', type: 'text' },
				{ marks: [{ type: 'code' }], text: 'Code', type: 'text' },
				{ type: 'hardBreak' },
				{ marks: [{ attrs: { href: HREF }, type: 'link' }], text: HREF, type: 'text' },
			],
			type: 'paragraph',
		},
		{ attrs: { level: 2 }, content: [{ text: 'Schritte', type: 'text' }], type: 'heading' },
		{
			attrs: { start: 3 },
			content: [
				{
					content: [
						{ content: [{ text: 'Angebot holen', type: 'text' }], type: 'paragraph' },
						{
							content: [
								{
									content: [
										{ content: [{ text: 'Zwei Firmen', type: 'text' }], type: 'paragraph' },
									],
									type: 'listItem',
								},
							],
							type: 'bulletList',
						},
					],
					type: 'listItem',
				},
			],
			type: 'orderedList',
		},
		{
			content: [{ content: [{ text: 'Laut Protokoll', type: 'text' }], type: 'paragraph' }],
			type: 'blockquote',
		},
		{ content: [{ text: 'Zeile eins\n\tZeile zwei', type: 'text' }], type: 'codeBlock' },
	],
	type: 'doc',
};

const meta = preview.meta({ component: RichTextViewComponent, title: 'Rich text/View' });

export const Everything = meta.story({
	args: { value: EVERYTHING },
	async play({ canvas, canvasElement }) {
		await expect(canvas.getByRole('heading', { level: 4 })).toHaveTextContent('Dachrinne');
		await expect(canvas.getByRole('link', { name: HREF })).toHaveAttribute('target', '_blank');
		await expect(canvasElement.querySelector('ol')).toHaveAttribute('start', '3');
	},
});

/* A long address wraps: nothing scrolls sideways. */
export const Narrow = meta.story({
	args: { value: EVERYTHING },
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play() {
		const page = document.documentElement;
		await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
	},
});
