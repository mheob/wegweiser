/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's types are mutable */
import { Extension, type Editor, type Extensions } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import type { Node } from '@tiptap/pm/model';
import { Plugin, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { StarterKit } from '@tiptap/starter-kit';
import { isLinkAddress, MAX_RICH_TEXT_DEPTH } from '@wegweiser/shared';

/**
 * Marks a transaction that loads a stored document, which may be deeper than what can be written.
 */
const LOADING = 'wgLoading';

/** The text styles, chosen in one menu of the toolbar. */
const STYLES = ['paragraph', 'heading'] as const;

/** The buttons of the toolbar after that menu, in their order. */
const BUTTONS = [
	'bulletList',
	'orderedList',
	'bold',
	'italic',
	'strike',
	'link',
	'quote',
	'code',
	'codeBlock',
	'clear',
] as const;

const TOOLS = [...STYLES, ...BUTTONS] as const;

type Tool = (typeof TOOLS)[number];

/** A pasted heading of a lower level, which the format does not have. */
const LOWER_HEADING = /<(?<end>\/?)h[2-6](?=[\s/>])/giu;

interface Format {
	isActive: (editor: Editor) => boolean;
	toggle: (editor: Editor) => boolean;
}

/**
 * @param editor - The editor.
 * @param style - A text style.
 * @returns Whether every block of text in the selection has it already.
 */
function hasStyle(editor: Editor, style: (typeof STYLES)[number]): boolean {
	const { from, to } = editor.state.selection;
	const types = new Set<string>();
	editor.state.doc.nodesBetween(from, to, (node) => {
		if (node.isTextblock) types.add(node.type.name);
	});
	return types.size === 1 && types.has(style);
}

/**
 * Gives the selection a text style. What has it already stays as it is: Tiptap would take it out of
 * its list or quote, because there is nothing else it could change.
 *
 * @param editor - The editor.
 * @param style - The style.
 * @returns Whether the selection has the style now.
 */
function setStyle(editor: Editor, style: (typeof STYLES)[number]): boolean {
	if (hasStyle(editor, style)) return true;
	return style === 'paragraph'
		? editor.commands.setParagraph()
		: editor.commands.setHeading({ level: 1 });
}

/**
 * Turns headings, lists, quotes and code blocks into plain paragraphs and removes every mark but
 * links: in the selection, or in the whole text without one. No text is lost, and one undo brings the
 * formatting back.
 *
 * @param editor - The editor.
 * @returns Whether it happened.
 */
function clearFormatting(editor: Editor): boolean {
	const { empty, from } = editor.state.selection;
	const chain = editor
		.chain()
		// An address that was code must not become a link now.
		.setMeta('preventAutolink', true);
	if (empty) chain.selectAll();
	chain
		.command(({ state, tr }) => {
			// A step of its own for undo, apart from what was typed just before.
			closeHistory(tr);
			const marks = Object.values(state.schema.marks).filter((mark) => mark.name !== 'link');
			for (const { $from, $to } of tr.selection.ranges) {
				for (const mark of marks) tr.removeMark($from.pos, $to.pos, mark);
				// Here and not with the rest: only this turns the line ends of code into line breaks.
				// oxlint-disable-next-line typescript/no-non-null-assertion -- every schema here has it
				tr.setBlockType($from.pos, $to.pos, state.schema.nodes['paragraph']);
			}
			return true;
		})
		.clearNodes();
	if (empty) {
		chain.command(({ tr }) => {
			const position = tr.mapping.map(from);
			tr.setSelection(TextSelection.near(tr.doc.resolve(position)));
			// Also what was chosen for the next text.
			tr.setStoredMarks([]);
			return true;
		});
	}
	return chain.run();
}

/** What each tool but the link does: the link needs an address first. */
const FORMATS: Readonly<Record<Exclude<Tool, 'link'>, Format>> = {
	bold: {
		isActive: (editor) => editor.isActive('bold'),
		toggle: (editor) => editor.commands.toggleBold(),
	},
	bulletList: {
		isActive: (editor) => editor.isActive('bulletList'),
		toggle: (editor) => editor.commands.toggleBulletList(),
	},
	// An action, never pressed.
	clear: { isActive: () => false, toggle: clearFormatting },
	code: {
		isActive: (editor) => editor.isActive('code'),
		toggle: (editor) => editor.commands.toggleCode(),
	},
	codeBlock: {
		isActive: (editor) => editor.isActive('codeBlock'),
		toggle: (editor) => editor.commands.toggleCodeBlock(),
	},
	heading: {
		isActive: (editor) => editor.isActive('heading'),
		toggle: (editor) => setStyle(editor, 'heading'),
	},
	italic: {
		isActive: (editor) => editor.isActive('italic'),
		toggle: (editor) => editor.commands.toggleItalic(),
	},
	orderedList: {
		isActive: (editor) => editor.isActive('orderedList'),
		toggle: (editor) => editor.commands.toggleOrderedList(),
	},
	paragraph: {
		isActive: (editor) => editor.isActive('paragraph'),
		toggle: (editor) => setStyle(editor, 'paragraph'),
	},
	quote: {
		isActive: (editor) => editor.isActive('blockquote'),
		toggle: (editor) => editor.commands.toggleBlockquote(),
	},
	strike: {
		isActive: (editor) => editor.isActive('strike'),
		toggle: (editor) => editor.commands.toggleStrike(),
	},
};

/**
 * @param node - A node of the editor's document.
 * @returns Its depth as the schema counts it: the node is one level, and a text block holds text,
 *   also before anything is typed into it.
 */
function depthOf(node: Node): number {
	if (node.isTextblock) return 2;
	let deepest = 0;
	// oxlint-disable-next-line unicorn/no-array-for-each -- a ProseMirror node, not an array
	node.forEach((child) => {
		deepest = Math.max(deepest, depthOf(child));
	});
	return deepest + 1;
}

/**
 * Refuses what would nest deeper than the format allows, by whatever way: Tab, a button or pasting.
 * A stored document that is deeper already can still be edited.
 *
 * @param transaction - A change.
 * @param state - What it would change.
 * @returns Whether it may happen.
 */
function keepsDepth(transaction: Transaction, state: EditorState): boolean {
	if (!transaction.docChanged || transaction.getMeta(LOADING) === true) return true;
	const depth = depthOf(transaction.doc);
	return depth <= MAX_RICH_TEXT_DEPTH || depth <= depthOf(state.doc);
}

/**
 * Pasted HTML can start a numbered list at a negative number or at no number.
 *
 * @param state - The state after a change.
 * @returns The change that makes such a list start at 1; null when there is none.
 */
function repairListStarts(state: EditorState): Transaction | null {
	const transaction = state.tr;
	state.doc.descendants((node, position) => {
		if (node.type.name !== 'orderedList') return;
		const start: unknown = node.attrs['start'];
		if (typeof start !== 'number' || !Number.isInteger(start) || start < 0) {
			transaction.setNodeAttribute(position, 'start', 1);
		}
	});
	return transaction.docChanged ? transaction : null;
}

interface EditorCalls {
	/** `Mod-Enter`. */
	submit: () => void;
	/** `Mod-K`. */
	openLink: () => void;
}

/**
 * The formats of the schema and nothing else, the keys beyond Tiptap's own and the limits that hold
 * while writing.
 *
 * @param calls - What the two keys that concern the component call.
 * @param calls.openLink - Opens the link form.
 * @param calls.submit - Reports the wish to send.
 * @returns The extensions of the editor.
 */
function editorExtensions({ openLink, submit }: EditorCalls): Extensions {
	const rules = Extension.create({
		addKeyboardShortcuts() {
			return {
				// Tiptap's own takes a plain line out of its list.
				'Mod-Alt-0': () => setStyle(this.editor, 'paragraph'),
				// Before the line break Tiptap binds to the same key.
				'Mod-Enter': () => {
					submit();
					return true;
				},
				'Mod-Shift-c': () => this.editor.commands.toggleCodeBlock(),
				'Mod-k': () => {
					openLink();
					return true;
				},
				// Or the browser underlines by itself, for a moment, what the format does not have.
				'Mod-u': () => true,
			};
		},
		addProseMirrorPlugins() {
			return [
				new Plugin({
					appendTransaction: (transactions, _before, state) =>
						transactions.some((transaction) => transaction.docChanged)
							? repairListStarts(state)
							: null,
					filterTransaction: keepsDepth,
					props: {
						transformPastedHTML: (html) => html.replaceAll(LOWER_HEADING, '<$<end>h1'),
					},
				}),
			];
		},
		name: 'wegweiserRules',
		priority: 1000,
	});

	const formats = StarterKit.configure({
		heading: { levels: [1] },
		horizontalRule: false,
		link: {
			// Also asked for pasted markup.
			isAllowedUri: (url) => isLinkAddress(url),
			openOnClick: false,
			// Also asked for typed and pasted addresses.
			shouldAutoLink: isLinkAddress,
		},
		// It would add an empty line to a stored document as soon as anything happens.
		trailingNode: false,
		underline: false,
	});

	return [formats, rules];
}

export { BUTTONS, editorExtensions, FORMATS, LOADING, STYLES, TOOLS };
export type { Tool };
