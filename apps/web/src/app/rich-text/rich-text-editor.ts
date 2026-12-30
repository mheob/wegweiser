/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM and editor types are mutable */
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	effect,
	ElementRef,
	inject,
	input,
	output,
	signal,
	untracked,
	viewChild,
	ViewEncapsulation,
} from '@angular/core';
import { Editor, type JSONContent } from '@tiptap/core';
import {
	hasText,
	isLinkAddress,
	richTextShapeSchema,
	sameRichText,
	type RichText,
} from '@wegweiser/shared';

import { TPipe } from '#/i18n/t-pipe';
import { editorExtensions, FORMATS, LOADING, TOOLS, type Tool } from '#/rich-text/editor-setup';
import { EditorToolbarComponent } from '#/rich-text/editor-toolbar';

/** A document for the editor to start from: it must never be given a string, which it reads as HTML. */
const EMPTY: JSONContent = { content: [{ type: 'paragraph' }], type: 'doc' };

/** The keys of the list below the editor; `mod`, `shift` and the like are names in the catalog. */
const SHORTCUTS = [
	{ keys: ['mod', 'alt', '0'], text: 'editor.tool.paragraph' },
	{ keys: ['mod', 'alt', '1'], text: 'editor.tool.heading1' },
	{ keys: ['mod', 'alt', '2'], text: 'editor.tool.heading2' },
	{ keys: ['mod', 'alt', '3'], text: 'editor.tool.heading3' },
	{ keys: ['mod', 'shift', '8'], text: 'editor.tool.bulletList' },
	{ keys: ['mod', 'shift', '7'], text: 'editor.tool.orderedList' },
	{ keys: ['mod', 'B'], text: 'editor.tool.bold' },
	{ keys: ['mod', 'I'], text: 'editor.tool.italic' },
	{ keys: ['mod', 'U'], text: 'editor.tool.underline' },
	{ keys: ['mod', 'shift', 'S'], text: 'editor.tool.strike' },
	{ keys: ['mod', 'K'], text: 'editor.tool.link' },
	{ keys: ['mod', 'shift', 'B'], text: 'editor.tool.quote' },
	{ keys: ['mod', 'E'], text: 'editor.tool.code' },
	{ keys: ['mod', 'shift', 'C'], text: 'editor.tool.codeBlock' },
	{ keys: ['shift', 'enter'], text: 'editor.shortcuts.lineBreak' },
	{ keys: ['tab'], text: 'editor.shortcuts.indent' },
	{ keys: ['shift', 'tab'], text: 'editor.shortcuts.outdent' },
	{ keys: ['mod', 'Z'], text: 'editor.shortcuts.undo' },
	{ keys: ['mod', 'shift', 'Z'], text: 'editor.shortcuts.redo' },
	{ keys: ['mod', 'enter'], text: 'editor.shortcuts.submit' },
	{ keys: ['escape'], text: 'editor.shortcuts.leave' },
] as const;

const KEY_NAMES = {
	alt: 'editor.key.alt',
	enter: 'editor.key.enter',
	escape: 'editor.key.escape',
	mod: 'editor.key.mod',
	shift: 'editor.key.shift',
	tab: 'editor.key.tab',
} as const;

function isNamedKey(key: string): key is keyof typeof KEY_NAMES {
	return Object.hasOwn(KEY_NAMES, key);
}

/** Makes the ids of each editor's link form its own. */
const EDITORS = { count: 0 };

/**
 * @param editor - The editor.
 * @returns Whether the cursor is in code, which takes no link.
 */
function isCode(editor: Editor): boolean {
	return editor.isActive('code') || editor.isActive('codeBlock');
}

/**
 * Links what the cursor is on or has selected; without either, the address becomes the text.
 *
 * @param editor - The editor.
 * @param href - The address.
 */
function linkTo(editor: Editor, href: string): void {
	const chain = editor.chain();
	if (editor.isActive('link')) chain.extendMarkRange('link').setLink({ href });
	else if (editor.state.selection.empty) {
		chain.insertContent({ marks: [{ attrs: { href }, type: 'link' }], text: href, type: 'text' });
	} else chain.setLink({ href });
	chain.run();
}

/**
 * @param document - What the editor holds or is given.
 * @returns It as the schema reads it, without the editor's extra attributes; null without text. What
 *   the schema cannot read stays as it is, for the owner's check to refuse.
 */
function written(document: unknown): RichText | null {
	if (document === null) return null;
	const parsed = richTextShapeSchema.safeParse(document);
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- passed on to be refused
	if (!parsed.success) return document as RichText;
	return hasText(parsed.data) ? parsed.data : null;
}

/**
 * The editor of formatted text. It starts from `value` and reports every edit through `changed`.
 *
 * The owner echoes `changed` back into `value`. What was typed and not echoed is unsent, and no other
 * `value` replaces it, whether the editor has the focus or not: it may be the answer to an earlier
 * save. Such a `value` waits, and is taken once the text is again what the two last agreed on; an echo
 * of the typed text drops it.
 *
 * A later `value` replaces the text when nothing is unsent. A `value` equal to the one before is no
 * news. So to clear the editor, for example after sending a comment, echo while the person writes and
 * then set `value` to null.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	// The editor builds the elements of the text itself, so the styles cannot be scoped by Angular.
	encapsulation: ViewEncapsulation.None,
	host: { '(blur)': 'stopBeingFocusable()', '(keydown)': 'escape($event)' },
	imports: [EditorToolbarComponent, TPipe],
	selector: 'app-rich-text-editor',
	styleUrl: './rich-text-editor.css',
	templateUrl: './rich-text-editor.html',
})
export class RichTextEditorComponent {
	public readonly value = input.required<RichText | null>();
	/** The accessible name of the textbox. */
	public readonly label = input.required<string>();
	public readonly describedBy = input<string | null>(null);
	public readonly invalid = input(false);

	/** Every edit: the document, null without text. */
	public readonly changed = output<RichText | null>();
	/** The focus left the editor and its toolbar. */
	public readonly left = output();
	/** `Cmd`/`Ctrl`+`Enter`. */
	public readonly submitted = output();

	protected readonly id = `rich-text-editor-${(EDITORS.count += 1)}`;

	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly frame = viewChild.required<ElementRef<HTMLElement>>('frame');
	private readonly area = viewChild.required<ElementRef<HTMLElement>>('area');
	private readonly address = viewChild<ElementRef<HTMLInputElement>>('address');

	private readonly editor = signal<Editor | null>(null);
	protected readonly pressed = signal<ReadonlySet<Tool>>(new Set());
	/** The tools that cannot apply where the cursor is. */
	protected readonly unavailable = signal<ReadonlySet<Tool>>(new Set());
	/** The open link form, with the address of the link at the cursor. */
	protected readonly link = signal<{ href: string; linked: boolean } | null>(null);
	/** The address in the link form cannot be used. */
	protected readonly refused = signal(false);

	/** The last `value`, and what the editor held when it and the owner last agreed. */
	private given: RichText | null = null;
	private agreed: RichText | null = null;
	/** What the editor holds. */
	private readonly draft = signal<RichText | null>(null);
	/** A `value` that waits, because taking it would have removed unsent text. */
	private held: { readonly value: RichText | null } | null = null;
	/** `focus()` was asked for before the editor was there. */
	private wantsFocus = false;

	private readonly attributes = computed(() => {
		const describedBy = this.describedBy();
		return {
			'aria-invalid': String(this.invalid()),
			'aria-label': this.label(),
			'aria-multiline': 'true',
			class: 'wg-textarea',
			...(describedBy === null ? {} : { 'aria-describedby': describedBy }),
			role: 'textbox',
		};
	});

	protected readonly isLinkAddress = isLinkAddress;

	protected readonly shortcuts = SHORTCUTS.map(({ keys, text }) => ({
		keys: keys.map((key) => ({ key, name: isNamedKey(key) ? KEY_NAMES[key] : null })),
		text,
	}));

	public constructor() {
		afterNextRender(() => {
			this.create();
		});
		effect(() => {
			// In one effect, so that an owner's echo of an edit is seen before anything held back.
			const value = this.value();
			const draft = this.draft();
			const editor = this.editor();
			if (editor)
				untracked(() => {
					this.reconcile(editor, value, draft);
				});
		});
		effect(() => {
			const attributes = this.attributes();
			this.editor()?.setOptions({ editorProps: { attributes } });
		});
		effect(() => this.address()?.nativeElement.focus());
		inject(DestroyRef).onDestroy(() => this.editor()?.destroy());
	}

	public focus(): void {
		const editor = this.editor();
		if (editor) editor.view.focus();
		else this.wantsFocus = true;
	}

	protected use(tool: Tool): void {
		const editor = this.editor();
		if (!editor) return;
		if (tool === 'link') {
			this.openLink();
			return;
		}
		FORMATS[tool].toggle(editor);
		editor.view.focus();
	}

	protected applyLink(event: Event, field: HTMLInputElement): void {
		// The editor may stand in a form of its owner, which `Enter` must not send.
		event.preventDefault();
		const editor = this.editor();
		if (!editor) return;
		const href = field.value.trim();
		if (!isLinkAddress(href)) {
			this.refused.set(true);
			field.focus();
			return;
		}
		linkTo(editor, href);
		this.closeLink();
	}

	protected removeLink(): void {
		this.editor()?.chain().extendMarkRange('link').unsetLink().run();
		this.closeLink();
	}

	/** The focus goes back to the text first, so that it does not leave with the form. */
	protected closeLink(): void {
		this.editor()?.view.focus();
		this.link.set(null);
	}

	/**
	 * A click beside the text and the fields must not take the focus, which would leave the editor:
	 * on a button, a label, the list of keys or the space between.
	 *
	 * @param event - The `mousedown` anywhere in the component.
	 */
	protected keepFocus(event: Event): void {
		const { target } = event;
		if (target instanceof HTMLInputElement) return;
		if (target instanceof Node && this.area().nativeElement.contains(target)) return;
		event.preventDefault();
	}

	protected focusOut(event: FocusEvent): void {
		const next = event.relatedTarget;
		if (next instanceof Node && this.frame().nativeElement.contains(next)) return;
		this.left.emit();
	}

	/**
	 * `Escape` closes the link form, else leaves the editor. Once left, it is the surroundings' key.
	 *
	 * @param event - A key pressed anywhere in the component.
	 */
	protected escape(event: KeyboardEvent): void {
		const host = this.host.nativeElement;
		if (event.key !== 'Escape' || event.isComposing || event.target === host) return;
		event.preventDefault();
		event.stopPropagation();
		if (this.link()) this.closeLink();
		else this.leave();
	}

	/**
	 * The component takes the focus itself. It can only then: a focusable component would also take it
	 * on every click beside the text.
	 */
	private leave(): void {
		const host = this.host.nativeElement;
		host.tabIndex = -1;
		host.focus();
	}

	protected stopBeingFocusable(): void {
		this.host.nativeElement.removeAttribute('tabindex');
	}

	private openLink(): void {
		const editor = this.editor();
		if (!editor || isCode(editor)) return;
		const href: unknown = editor.getAttributes('link')['href'];
		this.refused.set(false);
		this.link.set({
			href: typeof href === 'string' ? href : '',
			linked: editor.isActive('link'),
		});
		// Already open: the field is there, so the effect does not run again.
		this.address()?.nativeElement.focus();
	}

	private create(): void {
		const value = untracked(this.value);
		const editor = this.build(value);
		this.given = written(value);
		this.agreed = written(editor.getJSON());
		this.draft.set(this.agreed);
		this.showPressed(editor);
		this.editor.set(editor);
		if (this.wantsFocus) editor.view.focus();
	}

	private build(value: RichText | null): Editor {
		return new Editor({
			content: value ?? EMPTY,
			editorProps: { attributes: untracked(this.attributes) },
			element: this.area().nativeElement,
			extensions: editorExtensions({
				openLink: () => {
					this.openLink();
				},
				submit: () => {
					this.submitted.emit();
				},
			}),
			// Its styles are in the component's CSS: a `<style>` it adds would need the CSP's leave.
			injectCSS: false,
			onTransaction: ({ editor: current }) => {
				this.showPressed(current);
			},
			onUpdate: ({ editor: current }) => {
				const draft = written(current.getJSON());
				this.draft.set(draft);
				this.changed.emit(draft);
			},
		});
	}

	private showPressed(editor: Editor): void {
		this.unavailable.set(new Set(isCode(editor) ? ['link'] : []));
		this.pressed.set(
			new Set(
				TOOLS.filter((tool) =>
					tool === 'link' ? editor.isActive('link') : FORMATS[tool].isActive(editor),
				),
			),
		);
	}

	/**
	 * Brings `value` and the text together, as the class describes.
	 *
	 * @param editor - The editor.
	 * @param value - The `value` now.
	 * @param draft - What the editor holds now.
	 */
	private reconcile(editor: Editor, value: RichText | null, draft: RichText | null): void {
		const given = written(value);
		if (!sameRichText(given, this.given)) {
			this.given = given;
			this.held = { value };
		}
		// An echo, or the typed text has become what was held back: there is nothing left to take.
		if (this.held && sameRichText(written(this.held.value), draft)) {
			this.agreed = draft;
			this.held = null;
		}
		if (this.held && sameRichText(draft, this.agreed)) this.load(editor, this.held.value);
	}

	private load(editor: Editor, value: RichText | null): void {
		editor
			.chain()
			.setMeta(LOADING, true)
			.setMeta('addToHistory', false)
			.setMeta('preventAutolink', true)
			.setContent(value ?? EMPTY, { emitUpdate: false })
			.run();
		this.held = null;
		this.agreed = written(editor.getJSON());
		this.draft.set(this.agreed);
	}
}
