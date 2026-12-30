/* oxlint-disable typescript/prefer-readonly-parameter-types -- the document types are mutable arrays */
import { TestBed } from '@angular/core/testing';
import type { RichBlock, RichMark, RichText } from '@wegweiser/shared';
import { assert, describe, expect, it } from 'vite-plus/test';

import { RichTextViewComponent } from '#/rich-text/rich-text-view';

async function render(content: RichBlock[], headingOffset?: number): Promise<HTMLElement> {
	const fixture = TestBed.createComponent(RichTextViewComponent);
	const value: RichText = { content, type: 'doc' };
	fixture.componentRef.setInput('value', value);
	if (headingOffset !== undefined) fixture.componentRef.setInput('headingOffset', headingOffset);
	await fixture.whenStable();

	const host: unknown = fixture.nativeElement;
	assert(host instanceof HTMLElement);
	return host;
}

function paragraph(text: string, marks?: RichMark[]): RichBlock {
	return { content: [{ marks, text, type: 'text' }], type: 'paragraph' };
}

function heading(level: 1 | 2 | 3): RichBlock {
	return { attrs: { level }, content: [{ text: `Ebene ${level}`, type: 'text' }], type: 'heading' };
}

describe(RichTextViewComponent, () => {
	it('renders headings below the panel, from h4 on', async () => {
		const host = await render([heading(1), heading(2), heading(3)]);

		expect(host.querySelector('h4')?.textContent).toBe('Ebene 1');
		expect(host.querySelector('h5')?.textContent).toBe('Ebene 2');
		expect(host.querySelector('h6')?.textContent).toBe('Ebene 3');
	});

	it('moves headings by the offset and stops at h6', async () => {
		const host = await render([heading(1), heading(3)], 5);

		expect([...host.querySelectorAll('h6')].map((element) => element.textContent)).toStrictEqual([
			'Ebene 1',
			'Ebene 3',
		]);
	});

	it('renders lists, list items and the start of an ordered list', async () => {
		const host = await render([
			{ content: [{ content: [paragraph('Punkt')], type: 'listItem' }], type: 'bulletList' },
			{
				attrs: { start: 3 },
				content: [
					{
						content: [
							paragraph('Drei'),
							{
								content: [{ content: [paragraph('Innen')], type: 'listItem' }],
								type: 'bulletList',
							},
						],
						type: 'listItem',
					},
				],
				type: 'orderedList',
			},
		]);

		expect(host.querySelector('ul > li > p')?.textContent).toBe('Punkt');
		expect(host.querySelector('ol')?.getAttribute('start')).toBe('3');
		expect(host.querySelector('ol > li > ul > li > p')?.textContent).toBe('Innen');
	});

	it('renders quotes, code blocks and line breaks', async () => {
		const host = await render([
			{ content: [paragraph('Zitat')], type: 'blockquote' },
			{ content: [{ text: 'eins\n  zwei', type: 'text' }], type: 'codeBlock' },
			{
				content: [
					{ text: 'oben', type: 'text' },
					{ type: 'hardBreak' },
					{ text: 'unten', type: 'text' },
				],
				type: 'paragraph',
			},
		]);

		expect(host.querySelector('blockquote > p')?.textContent).toBe('Zitat');
		expect(host.querySelector('pre > code')?.textContent).toBe('eins\n  zwei');
		expect(host.querySelector('p br')).not.toBeNull();
	});

	it('adds no space of its own and keeps the space of the text', async () => {
		const host = await render([
			{
				content: [
					{ text: 'Ein ', type: 'text' },
					{ marks: [{ type: 'bold' }], text: 'fett', type: 'text' },
					{ text: 'es  Wort', type: 'text' },
				],
				type: 'paragraph',
			},
		]);

		expect(host.querySelector('p')?.textContent).toBe('Ein fettes  Wort');
	});

	it('keeps the line of an empty paragraph', async () => {
		const host = await render([{ type: 'paragraph' }]);

		expect(host.querySelector('p > br')).not.toBeNull();
	});

	it.each([
		{ content: undefined, name: 'no content' },
		{ content: [], name: 'an empty list' },
		{ content: [{ type: 'hardBreak' as const }], name: 'only a line break' },
		{ content: [{ text: '  ', type: 'text' as const }], name: 'only space' },
	])('renders a heading with $name as a paragraph, not a heading', async ({ content }) => {
		const host = await render([{ attrs: { level: 1 }, content, type: 'heading' }]);

		expect(host.querySelector('h1, h2, h3, h4, h5, h6')).toBeNull();
		expect(host.querySelector('p br')).not.toBeNull();
	});

	it.each([
		['bold', 'strong'],
		['italic', 'em'],
		['underline', 'u'],
		['strike', 's'],
		['code', 'code'],
	] as const)('renders the mark %s as %s', async (type, element) => {
		const host = await render([paragraph('Wort', [{ type }])]);

		expect(host.querySelector(`p > ${element}`)?.textContent).toBe('Wort');
	});

	it('opens a link in a new tab without a way back', async () => {
		const href = 'https://example.org/plan';
		const host = await render([paragraph('Plan', [{ attrs: { href }, type: 'link' }])]);

		const link = host.querySelector('p > a');

		expect(link?.getAttribute('href')).toBe(href);
		expect(link?.getAttribute('target')).toBe('_blank');
		// cspell:disable-next-line
		expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
		expect(link?.textContent).toBe('Plan');
	});

	it('applies all nested marks', async () => {
		const host = await render([
			paragraph('alles', [
				{ attrs: { href: 'mailto:info@example.org' }, type: 'link' },
				{ type: 'bold' },
				{ type: 'italic' },
				{ type: 'underline' },
				{ type: 'strike' },
				{ type: 'code' },
			]),
		]);

		expect(host.querySelector('p > a > strong > em > u > s > code')?.textContent).toBe('alles');
	});

	it('shows markup in a text as text', async () => {
		const host = await render([
			paragraph('<img src=x>'),
			{ content: [{ text: '<img src=y>', type: 'text' }], type: 'codeBlock' },
		]);

		expect(host.querySelector('p')?.textContent).toBe('<img src=x>');
		expect(host.querySelector('pre')?.textContent).toBe('<img src=y>');
		expect(host.querySelector('img')).toBeNull();
	});
});
