/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's types are mutable */
import { Extension, type Editor, type Extensions } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, type EditorState, type Transaction } from '@tiptap/pm/state';
import { StarterKit } from '@tiptap/starter-kit';
import { isLinkAddress, MAX_RICH_TEXT_DEPTH } from '@wegweiser/shared';

/**
 * Marks a transaction that loads a stored document, which may be deeper than what can be written.
 */
const LOADING = 'wgLoading';

/** The buttons of the toolbar, in their order. */
const TOOLS = [
	'paragraph',
	'heading1',
	'heading2',
	'heading3',
	'bulletList',
	'orderedList',
	'bold',
	'italic',
	'underline',
	'strike',
	'link',
	'quote',
	'code',
	'codeBlock',
] as const;

type Tool = (typeof TOOLS)[number];

interface Format {
	isActive: (editor: Editor) => boolean;
	toggle: (editor: Editor) => boolean;
}

function heading(level: 1 | 2 | 3): Format {
	return {
		isActive: (editor) => editor.isActive('heading', { level }),
		toggle: (editor) => editor.commands.toggleHeading({ level }),
	};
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
	code: {
		isActive: (editor) => editor.isActive('code'),
		toggle: (editor) => editor.commands.toggleCode(),
	},
	codeBlock: {
		isActive: (editor) => editor.isActive('codeBlock'),
		toggle: (editor) => editor.commands.toggleCodeBlock(),
	},
	heading1: heading(1),
	heading2: heading(2),
	heading3: heading(3),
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
		toggle: (editor) => editor.commands.setParagraph(),
	},
	quote: {
		isActive: (editor) => editor.isActive('blockquote'),
		toggle: (editor) => editor.commands.toggleBlockquote(),
	},
	strike: {
		isActive: (editor) => editor.isActive('strike'),
		toggle: (editor) => editor.commands.toggleStrike(),
	},
	underline: {
		isActive: (editor) => editor.isActive('underline'),
		toggle: (editor) => editor.commands.toggleUnderline(),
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
				}),
			];
		},
		name: 'wegweiserRules',
		priority: 1000,
	});

	const formats = StarterKit.configure({
		heading: { levels: [1, 2, 3] },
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
	});

	return [formats, rules];
}

export { editorExtensions, FORMATS, LOADING, TOOLS };
export type { Tool };
