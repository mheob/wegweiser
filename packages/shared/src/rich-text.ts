/* oxlint-disable typescript/prefer-readonly-parameter-types -- the document types are what the schema and the editor give, mutable arrays */
// zod/mini with named imports, as in `#/api`.
import {
	array,
	custom,
	discriminatedUnion,
	gte,
	int,
	lazy,
	literal,
	maxLength,
	minLength,
	object,
	optional,
	pipe,
	refine,
	string,
	type ZodMiniType,
} from 'zod/mini';

import { linkedText } from '#/linked-text';

const MAX_RICH_TEXT_LENGTH = 10_000;
/** The document counts as a node, and as the first level of the depth. */
const MAX_RICH_TEXT_NODES = 1000;
/** A list level takes two nodes of depth. */
const MAX_RICH_TEXT_DEPTH = 20;
/** Only so that reading cannot overflow the stack; far beyond what can be written. */
const MAX_SHAPE_DEPTH = 100;
/** One of each. */
const MAX_MARKS = 6;
/** Of the document as JSON; the API takes bodies up to 100 KiB. */
const MAX_RICH_TEXT_BYTES = 80_000;

type RichMark =
	| { type: 'bold' | 'italic' | 'underline' | 'strike' | 'code' }
	| { type: 'link'; attrs: { href: string } };

type RichInline = { type: 'text'; text: string; marks?: RichMark[] } | { type: 'hardBreak' };

interface RichListItem {
	type: 'listItem';
	content: RichBlock[];
}

type RichBlock =
	| { type: 'paragraph'; content?: RichInline[] }
	| { type: 'heading'; attrs: { level: 1 | 2 | 3 }; content?: RichInline[] }
	| { type: 'bulletList'; content: RichListItem[] }
	| { type: 'orderedList'; attrs: { start: number }; content: RichListItem[] }
	| RichListItem
	| { type: 'blockquote'; content: RichBlock[] }
	| { type: 'codeBlock'; content?: { type: 'text'; text: string }[] };

interface RichText {
	type: 'doc';
	content: RichBlock[];
}

const LINK = /^(?:https?:\/\/|mailto:)[^\s\p{Cc}]+$/iu;

/**
 * `jsonb` stores neither a null character nor half of a surrogate pair.
 *
 * @param text - A string from the document.
 * @returns Whether the database can hold it.
 */
function isStorable(text: string): boolean {
	// `\p{Cs}` matches a lone surrogate only; the web app targets ES2022, without `isWellFormed`.
	return !text.includes('\u0000') && !/\p{Cs}/u.test(text);
}

/**
 * @param href - An address.
 * @returns Whether a link in formatted text may point there.
 */
function isLinkAddress(href: string): boolean {
	return LINK.test(href) && isStorable(href);
}

const isLink = refine<string>(isLinkAddress);
const hrefSchema = string().check(isLink);
const textSchema = string().check(minLength(1), refine(isStorable));

const plainMarkSchema = object({
	type: literal(['bold', 'italic', 'underline', 'strike', 'code']),
});
const linkAttributes = object({ href: hrefSchema });
const linkMarkSchema = object({ attrs: linkAttributes, type: literal('link') });
const markSchema = discriminatedUnion('type', [plainMarkSchema, linkMarkSchema]);
const areDistinct = refine<RichMark[]>(
	(marks) => new Set(marks.map(({ type }) => type)).size === marks.length,
);
const marksSchema = array(markSchema).check(maxLength(MAX_MARKS), areDistinct);

const textNodeSchema = object({
	marks: optional(marksSchema),
	text: textSchema,
	type: literal('text'),
});
const hardBreakSchema = object({ type: literal('hardBreak') });
const inlineSchema = discriminatedUnion('type', [textNodeSchema, hardBreakSchema]);
const inlineContentSchema = optional(array(inlineSchema));
/** Code takes no marks and no line break nodes. */
const codeNodeSchema = object({ text: textSchema, type: literal('text') });
const codeContentSchema = optional(array(codeNodeSchema));

/* oxlint-disable eslint/no-use-before-define -- lists and quotes hold blocks again; `lazy` reads them later */
/** A block that may stand anywhere; a list item stands in a list only. */
const childBlockSchema: ZodMiniType<RichBlock> = lazy(() => discriminatedUnion('type', topBlocks));
/* oxlint-enable eslint/no-use-before-define */

const childBlocksSchema = array(childBlockSchema).check(minLength(1));
const listItemSchema = object({ content: childBlocksSchema, type: literal('listItem') });
const itemsSchema = array(listItemSchema).check(minLength(1));
const levelAttributes = object({ level: literal([1, 2, 3]) });
const startSchema = int().check(gte(0));
const startAttributes = object({ start: startSchema });

const topBlocks = [
	object({ content: inlineContentSchema, type: literal('paragraph') }),
	object({ attrs: levelAttributes, content: inlineContentSchema, type: literal('heading') }),
	object({ content: itemsSchema, type: literal('bulletList') }),
	object({ attrs: startAttributes, content: itemsSchema, type: literal('orderedList') }),
	object({ content: childBlocksSchema, type: literal('blockquote') }),
	object({ content: codeContentSchema, type: literal('codeBlock') }),
] as const;

/** A node as far as it can be walked, whatever it really is. */
interface AnyNode {
	readonly text?: unknown;
	readonly content?: unknown;
	readonly type?: unknown;
}

interface Visit {
	node: AnyNode;
	depth: number;
}

/**
 * Walks without recursion, so that no nesting can overflow the stack.
 *
 * @param root - A document, or anything claiming to be one.
 * @yields {Visit} The root and each `content` entry with its depth, what is no object as an empty one.
 */
function* nodes(root: unknown): Generator<Visit> {
	const open = [{ depth: 1, value: root }];
	for (let next = open.pop(); next; next = open.pop()) {
		const { depth, value } = next;
		const node: AnyNode = typeof value === 'object' && value !== null ? value : {};
		yield { depth, node };
		const { content } = node;
		if (Array.isArray(content)) {
			for (const child of content) open.push({ depth: depth + 1, value: child });
		}
	}
}

/**
 * Checked before the schema, which follows the nesting by recursion.
 *
 * @param value - What claims to be a document.
 * @returns Whether it is within the node and depth limits.
 */
function isSmallTree(value: unknown): boolean {
	let count = 0;
	for (const { depth } of nodes(value)) {
		count += 1;
		if (depth > MAX_RICH_TEXT_DEPTH || count > MAX_RICH_TEXT_NODES) return false;
	}
	return true;
}

/**
 * @param value - What claims to be a document.
 * @returns Whether the schema can follow its nesting.
 */
function isShallow(value: unknown): boolean {
	for (const { depth } of nodes(value)) {
		if (depth > MAX_SHAPE_DEPTH) return false;
	}
	return true;
}

/**
 * `TextEncoder` is not part of the language, which is all this package assumes.
 *
 * @param text - Well-formed text.
 * @returns Its length in UTF-8 bytes.
 */
function byteLength(text: string): number {
	// Every byte that is not plain ASCII becomes one `%XX`.
	return encodeURI(text).replaceAll(/%[\dA-F]{2}/gu, '_').length;
}

/**
 * Checked after the schema, so that only what gets stored counts.
 *
 * @param doc - A valid document.
 * @returns Whether it is within the character and byte limits.
 */
function isShortEnough(doc: RichText): boolean {
	let length = 0;
	for (const { node } of nodes(doc)) {
		if (typeof node.text === 'string') length += node.text.length;
	}
	return length <= MAX_RICH_TEXT_LENGTH && byteLength(JSON.stringify(doc)) <= MAX_RICH_TEXT_BYTES;
}

const blocksSchema = array(childBlockSchema);
const documentShape = object({ content: blocksSchema, type: literal('doc') });
/**
 * Formatted text whatever its size, for reading what is stored. Unknown attributes are dropped,
 * unknown nodes and marks are refused.
 */
const richTextShapeSchema: ZodMiniType<RichText> = pipe(custom(isShallow), documentShape);

const limitedShapeSchema = richTextShapeSchema.check(refine(isShortEnough));

/** Formatted text as it may be written: the shape, within the limits. */
const richTextSchema: ZodMiniType<RichText> = pipe(custom(isSmallTree), limitedShapeSchema);

/**
 * @param doc - A document.
 * @returns Whether it shows anything but space.
 */
function hasText(doc: RichText): boolean {
	for (const { node } of nodes(doc)) {
		if (typeof node.text === 'string' && node.text.trim() !== '') return true;
	}
	return false;
}

/**
 * @param line - One line of plain text.
 * @returns It as a paragraph.
 */
function paragraphOf(line: string): RichBlock {
	if (line === '') return { type: 'paragraph' };
	const content = linkedText(line).map(({ link, text }): RichInline =>
		link && LINK.test(text)
			? { marks: [{ attrs: { href: text }, type: 'link' }], text, type: 'text' }
			: { text, type: 'text' },
	);
	return { content, type: 'paragraph' };
}

/**
 * @param text - Plain text as a person wrote it.
 * @returns One paragraph per line with the `https://` addresses linked; null for blank text.
 */
function plainTextToRichText(text: string): RichText | null {
	if (text.trim() === '') return null;
	return { content: text.split(/\r\n?|\n/u).map((line) => paragraphOf(line)), type: 'doc' };
}

/**
 * @param node - A node.
 * @returns Its text alone: a line per block that holds text, and per line break.
 */
function plainTextOf(node: AnyNode): string {
	const { content, text, type } = node;
	if (typeof text === 'string') return text;
	if (type === 'hardBreak') return '\n';
	if (!Array.isArray(content)) return '';
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as `nodes` takes them
	const children = content as AnyNode[];
	const holdsText = type === 'paragraph' || type === 'heading' || type === 'codeBlock';
	return children.map((child) => plainTextOf(child)).join(holdsText ? '' : '\n');
}

/**
 * @param doc - A document, within the depth of the shape.
 * @returns What it says without its formatting.
 */
function richTextToPlainText(doc: RichText): string {
	return plainTextOf(doc);
}

/**
 * @param _key - Unused.
 * @param value - A value on its way into JSON.
 * @returns The same, an object with its keys in order.
 */
function withSortedKeys(_key: string, value: unknown): unknown {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
	// oxlint-disable-next-line unicorn/no-array-sort -- a copy; the web app targets ES2022, without `toSorted`
	const entries = Object.entries(value).sort(([first], [second]) => first.localeCompare(second));
	return Object.fromEntries(entries);
}

/**
 * @param first - A document, or none.
 * @param second - Another one.
 * @returns Whether both say the same, in whatever order their keys are.
 */
function sameRichText(first: RichText | null, second: RichText | null): boolean {
	return JSON.stringify(first, withSortedKeys) === JSON.stringify(second, withSortedKeys);
}

export {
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
};
export type { RichBlock, RichInline, RichMark, RichText };
