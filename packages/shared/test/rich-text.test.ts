/* oxlint-disable typescript/prefer-readonly-parameter-types -- the document types are mutable */
/* oxlint-disable eslint/no-script-url -- the addresses the schema has to refuse */
import { assert, describe, expect, it } from 'vite-plus/test';

import {
	hasText,
	isLinkAddress,
	MAX_RICH_TEXT_BYTES,
	MAX_RICH_TEXT_DEPTH,
	MAX_RICH_TEXT_LENGTH,
	MAX_RICH_TEXT_NODES,
	plainTextToRichText,
	richTextSchema,
	richTextShapeSchema,
	richTextToPlainText,
	sameRichText,
	type RichBlock,
	type RichText,
} from '#/rich-text';

function doc(...content: RichBlock[]): RichText {
	return { content, type: 'doc' };
}

function paragraph(text: string): RichBlock {
	return { content: [{ text, type: 'text' }], type: 'paragraph' };
}

function emptyParagraphs(count: number): RichBlock[] {
	return Array.from({ length: count }, (): RichBlock => ({ type: 'paragraph' }));
}

function linkParagraph(href: string): RichBlock {
	return {
		content: [{ marks: [{ attrs: { href }, type: 'link' }], text: 'x', type: 'text' }],
		type: 'paragraph',
	};
}

function linked(href: string): RichText {
	return doc(linkParagraph(href));
}

function list(text: string): RichBlock {
	const blocks = [paragraph(text)];
	return { content: [{ content: blocks, type: 'listItem' }], type: 'bulletList' };
}

function accepts(value: unknown): boolean {
	return richTextSchema.safeParse(value).success;
}

function acceptsShape(value: unknown): boolean {
	return richTextShapeSchema.safeParse(value).success;
}

function marked(...types: string[]): unknown {
	const marks = types.map((type) => ({ type }));
	const content = [{ marks, text: 'x', type: 'text' }];
	return { content: [{ content, type: 'paragraph' }], type: 'doc' };
}

/**
 * @param depth - How many nodes down the deepest one is, the document counted as the first.
 * @returns A document nested that far.
 */
function nested(depth: number): RichText {
	let block: RichBlock = { type: 'paragraph' };
	for (let level = 2; level < depth; level += 1) block = { content: [block], type: 'blockquote' };
	return doc(block);
}

/**
 * @param bytes - The length wanted, within all other limits.
 * @returns A document of exactly that many bytes of JSON.
 */
function sized(bytes: number): RichText {
	const base = 'https://example.org/';
	const rest = bytes - JSON.stringify(linked(base)).length;
	return linked(base + 'a'.repeat(rest));
}

/**
 * @param level - A level.
 * @returns A document with a heading of that level.
 */
function headed(level: number): unknown {
	return { content: [{ attrs: { level }, type: 'heading' }], type: 'doc' };
}

// oxlint-disable-next-line vitest/prefer-describe-function-title -- the schema is an object, not a function
describe('richTextSchema', () => {
	it('accepts every supported node and mark', () => {
		const document = doc(
			{ attrs: { level: 1 }, content: [{ text: 'a', type: 'text' }], type: 'heading' },
			{ attrs: { level: 1 }, type: 'heading' },
			{
				content: [
					{
						marks: [{ type: 'bold' }, { type: 'italic' }, { type: 'strike' }, { type: 'code' }],
						text: 'b',
						type: 'text',
					},
					{ type: 'hardBreak' },
					{
						marks: [{ attrs: { href: 'mailto:beirat@example.org' }, type: 'link' }],
						text: 'c',
						type: 'text',
					},
					{
						marks: [{ attrs: { href: 'http://example.org' }, type: 'link' }],
						text: 'd',
						type: 'text',
					},
				],
				type: 'paragraph',
			},
			{ type: 'paragraph' },
			list('e'),
			{
				attrs: { start: 3 },
				content: [{ content: [paragraph('f')], type: 'listItem' }],
				type: 'orderedList',
			},
			{ content: [paragraph('g')], type: 'blockquote' },
			{ content: [{ text: 'h\ni', type: 'text' }], type: 'codeBlock' },
		);

		expect(richTextSchema.parse(document)).toStrictEqual(document);
	});

	it('takes what Tiptap writes and drops what it does not keep', () => {
		const attrs = {
			class: null,
			href: 'https://example.org',
			rel: 'nofollow',
			target: '_blank',
			title: null,
		};
		const item = { content: [paragraph('a')], type: 'listItem' };
		const code = [{ text: 'b', type: 'text' }];
		const linkText = { marks: [{ attrs, type: 'link' }], text: 'x', type: 'text' };
		const parsed = richTextSchema.parse({
			content: [
				{ attrs: { start: 1, type: null }, content: [item], type: 'orderedList' },
				{ attrs: { language: null }, content: code, type: 'codeBlock' },
				{ content: [linkText], type: 'paragraph' },
			],
			type: 'doc',
		});

		expect(parsed).toStrictEqual(
			doc(
				{
					attrs: { start: 1 },
					content: [{ content: [paragraph('a')], type: 'listItem' }],
					type: 'orderedList',
				},
				{ content: [{ text: 'b', type: 'text' }], type: 'codeBlock' },
				linkParagraph('https://example.org'),
			),
		);
	});

	it('refuses a repeated mark and more marks than there are', () => {
		const all = marked('bold', 'italic', 'strike', 'code');
		const twice = marked('bold', 'bold');
		const six = marked('bold', 'italic', 'strike', 'code', 'bold', 'italic');

		expect(accepts(all)).toBe(true);
		expect(accepts(twice)).toBe(false);
		expect(accepts(six)).toBe(false);
	});

	it('knows no underline and only one heading level', () => {
		expect(accepts(marked('underline'))).toBe(false);
		expect(accepts(headed(1))).toBe(true);
		expect(accepts(headed(2))).toBe(false);
		expect(accepts(headed(3))).toBe(false);
	});

	it('counts content entries that are no nodes', () => {
		const content = Array.from({ length: MAX_RICH_TEXT_NODES }, () => 1);
		const result = richTextSchema.safeParse({ content, type: 'doc' });

		// One issue for the whole document: the limit stops it before the schema looks at each entry.
		expect(result.error?.issues).toHaveLength(1);
	});

	it('strips link attributes other than href', () => {
		const attrs = { class: null, href: 'https://example.org', rel: 'nofollow', target: '_blank' };
		const parsed = richTextSchema.parse({
			content: [
				{
					content: [{ marks: [{ attrs, type: 'link' }], text: 'x', type: 'text' }],
					type: 'paragraph',
				},
			],
			type: 'doc',
		});

		expect(parsed).toStrictEqual(linked('https://example.org'));
	});

	it.each([
		'javascript:alert(1)',
		'JavaScript:alert(1)',
		' javascript:alert(1)',
		'data:text/html,x',
		'/tasks/1',
		'example.org',
		'https://',
		'https://example .org',
	])('refuses the link "%s"', (href) => {
		expect(accepts(linked(href))).toBe(false);
	});

	it.each([
		['an image', { attrs: { src: 'https://example.org/a.png' }, type: 'image' }],
		['a table', { content: [], type: 'table' }],
		[
			'an unknown mark',
			{ content: [{ marks: [{ type: 'highlight' }], text: 'x', type: 'text' }], type: 'paragraph' },
		],
		['a list item on its own', { content: [{ type: 'paragraph' }], type: 'listItem' }],
		['an empty list', { content: [], type: 'bulletList' }],
		['an empty text', { content: [{ text: '', type: 'text' }], type: 'paragraph' }],
		['a fourth heading level', { attrs: { level: 4 }, type: 'heading' }],
	])('refuses %s', (_name, block) => {
		expect(accepts({ content: [block], type: 'doc' })).toBe(false);
	});

	it.each(['a\u0000b', 'a\uD800b'])('refuses what the database cannot store (%j)', (text) => {
		const written = paragraph(text);
		const address = linked(`https://example.org/${text}`);

		expect(accepts(doc(written))).toBe(false);
		expect(accepts(address)).toBe(false);
	});

	it('refuses too many characters by one', () => {
		const half = 'a'.repeat(MAX_RICH_TEXT_LENGTH / 2);
		const most = paragraph(half);
		const more = paragraph(`${half}a`);

		expect(accepts(doc(most, most))).toBe(true);
		expect(accepts(doc(most, more))).toBe(false);
	});

	it('refuses too many nodes by one', () => {
		// The document is a node itself.
		const most = emptyParagraphs(MAX_RICH_TEXT_NODES - 1);
		const more = emptyParagraphs(MAX_RICH_TEXT_NODES);

		expect(accepts(doc(...most))).toBe(true);
		expect(accepts(doc(...more))).toBe(false);
	});

	it('refuses a nesting too deep by one', () => {
		const deepEnough = nested(MAX_RICH_TEXT_DEPTH);
		const deeper = nested(MAX_RICH_TEXT_DEPTH + 1);

		expect(accepts(deepEnough)).toBe(true);
		expect(accepts(deeper)).toBe(false);
	});

	it('refuses a very deep nesting without overflowing', () => {
		const deepest = nested(100_000);

		expect(accepts(deepest)).toBe(false);
	});

	it('refuses too many bytes by one', () => {
		const most = sized(MAX_RICH_TEXT_BYTES);
		const more = sized(MAX_RICH_TEXT_BYTES + 1);

		expect(accepts(most)).toBe(true);
		expect(accepts(more)).toBe(false);
	});

	it('counts bytes, not characters', () => {
		const href = `https://example.org/${'€'.repeat(MAX_RICH_TEXT_BYTES / 3)}`;

		expect(accepts(linked(href))).toBe(false);
	});
});

// oxlint-disable-next-line vitest/prefer-describe-function-title -- the schema is an object, not a function
describe('richTextShapeSchema', () => {
	it('takes a text over the limits of length, nodes, bytes and depth', () => {
		const long = paragraph('a'.repeat(MAX_RICH_TEXT_LENGTH + 1));
		const many = emptyParagraphs(MAX_RICH_TEXT_NODES);
		const large = sized(MAX_RICH_TEXT_BYTES + 1);
		const deeper = nested(MAX_RICH_TEXT_DEPTH + 1);

		expect(acceptsShape(doc(long))).toBe(true);
		expect(acceptsShape(doc(...many))).toBe(true);
		expect(acceptsShape(large)).toBe(true);
		expect(acceptsShape(deeper)).toBe(true);
	});

	it('keeps the checks of structure and links', () => {
		const script = linked('javascript:alert(1)');

		expect(acceptsShape(script)).toBe(false);
		expect(acceptsShape({ content: [{ type: 'table' }], type: 'doc' })).toBe(false);
	});

	it('refuses a very deep nesting without overflowing', () => {
		const deepest = nested(100_000);

		expect(acceptsShape(deepest)).toBe(false);
	});
});

describe(hasText, () => {
	it('is false for empty paragraphs, spaces and hard breaks', () => {
		expect(
			hasText(
				doc(
					{ type: 'paragraph' },
					{ content: [{ text: '  ', type: 'text' }, { type: 'hardBreak' }], type: 'paragraph' },
				),
			),
		).toBe(false);
	});

	it('finds text deep inside', () => {
		const document = doc(list('a'));

		expect(hasText(document)).toBe(true);
	});
});

describe(plainTextToRichText, () => {
	it('keeps the lines and links addresses', () => {
		expect(plainTextToRichText('Vor dem Winter.\n\nAngebot: https://example.org/a.')).toStrictEqual(
			doc(
				paragraph('Vor dem Winter.'),
				{ type: 'paragraph' },
				{
					content: [
						{ text: 'Angebot: ', type: 'text' },
						{
							marks: [{ attrs: { href: 'https://example.org/a' }, type: 'link' }],
							text: 'https://example.org/a',
							type: 'text',
						},
						{ text: '.', type: 'text' },
					],
					type: 'paragraph',
				},
			),
		);
	});

	it('leaves an address the schema refuses as text', () => {
		const address = 'https://example.org/a\u0001b';
		const document = plainTextToRichText(address);

		expect(document).toStrictEqual(doc(paragraph(address)));
		expect(accepts(document)).toBe(true);
	});

	it('keeps a text too long to be written again readable', () => {
		const document = plainTextToRichText(Array.from({ length: 600 }, () => 'a').join('\n'));

		expect(acceptsShape(document)).toBe(true);
		expect(accepts(document)).toBe(false);
	});

	it('takes Windows line breaks', () => {
		expect(plainTextToRichText('a\r\nb')).toStrictEqual(doc(paragraph('a'), paragraph('b')));
	});

	it.each(['', '  \n '])('is null for "%s"', (text) => {
		expect(plainTextToRichText(text)).toBeNull();
	});
});

describe(sameRichText, () => {
	const one = doc(paragraph('a'));

	it('ignores key order', () => {
		// oxlint-disable eslint/sort-keys -- the order is what is tested
		const reordered: RichText = {
			type: 'doc',
			content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }],
		};
		// oxlint-enable eslint/sort-keys

		expect(sameRichText(one, reordered)).toBe(true);
	});

	it('tells different documents and nothing apart', () => {
		const other = doc(paragraph('b'));

		expect(sameRichText(one, other)).toBe(false);
		expect(sameRichText(one, null)).toBe(false);
		expect(sameRichText(null, null)).toBe(true);
	});
});

describe(isLinkAddress, () => {
	it('allows http, https and mailto and nothing else', () => {
		const allowed = ['http://example.org', 'HTTPS://example.org/a', 'mailto:a@example.org'];
		const refused = ['javascript:alert(1)', 'data:text/html,a', 'ftp://example.org', 'example.org'];

		expect(allowed.filter((href) => !isLinkAddress(href))).toStrictEqual([]);
		expect(refused.filter((href) => isLinkAddress(href))).toStrictEqual([]);
	});
});

describe(richTextToPlainText, () => {
	it('gives the text with a line per block and line break, without formatting', () => {
		const document = doc(
			{ attrs: { level: 1 }, content: [{ text: 'Titel', type: 'text' }], type: 'heading' },
			{
				content: [
					{ text: 'Ein ', type: 'text' },
					{ marks: [{ type: 'bold' }], text: 'Wort', type: 'text' },
					{ type: 'hardBreak' },
					{ text: 'weiter', type: 'text' },
				],
				type: 'paragraph',
			},
			{
				content: [{ content: [paragraph('Punkt'), paragraph('Zwei')], type: 'listItem' }],
				type: 'bulletList',
			},
			{ type: 'paragraph' },
			{ content: [{ text: 'a\nb', type: 'text' }], type: 'codeBlock' },
		);

		expect(richTextToPlainText(document)).toBe('Titel\nEin Wort\nweiter\nPunkt\nZwei\n\na\nb');
	});

	it('is the text that was converted', () => {
		const text = 'Siehe https://example.org/a.\n\nDanke';
		const converted = plainTextToRichText(text);

		assert(converted);

		expect(richTextToPlainText(converted)).toBe(text);
	});
});
