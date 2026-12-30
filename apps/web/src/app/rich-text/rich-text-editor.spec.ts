/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM and document types are mutable */
/* oxlint-disable eslint/no-script-url -- the addresses the editor has to refuse */
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { Editor } from '@tiptap/core';
import { richTextSchema, type RichBlock, type RichInline, type RichText } from '@wegweiser/shared';
import { assert, describe, expect, it, onTestFinished, vi } from 'vite-plus/test';

import { RichTextEditorComponent } from '#/rich-text/rich-text-editor';

type RichListItem = Extract<RichBlock, { type: 'listItem' }>;

interface Rendered {
	readonly fixture: ComponentFixture<RichTextEditorComponent>;
	readonly host: HTMLElement;
	readonly editor: Editor;
	readonly changes: (RichText | null)[];
	readonly left: () => number;
	readonly submitted: () => number;
}

function paragraph(text: string): RichBlock {
	return { content: [{ text, type: 'text' }], type: 'paragraph' };
}

function doc(...content: RichBlock[]): RichText {
	return { content, type: 'doc' };
}

async function render(value: RichText | null = null): Promise<Rendered> {
	const fixture = TestBed.createComponent(RichTextEditorComponent);
	fixture.componentRef.setInput('label', 'Beschreibung');
	fixture.componentRef.setInput('value', value);

	const changes: (RichText | null)[] = [];
	let left = 0;
	let submitted = 0;
	fixture.componentInstance.changed.subscribe((change) => {
		changes.push(change);
	});
	fixture.componentInstance.left.subscribe(() => {
		left += 1;
	});
	fixture.componentInstance.submitted.subscribe(() => {
		submitted += 1;
	});
	await fixture.whenStable();

	const host: unknown = fixture.nativeElement;
	assert(host instanceof HTMLElement);
	document.body.append(host);
	onTestFinished(() => {
		fixture.destroy();
		host.remove();
	});
	const textbox = host.querySelector<HTMLElement & { editor?: Editor }>('.ProseMirror');
	assert(textbox?.editor);
	return {
		changes,
		editor: textbox.editor,
		fixture,
		host,
		left: () => left,
		submitted: () => submitted,
	};
}

function type(editor: Editor, text: string): void {
	editor.commands.insertContent({ text, type: 'text' });
}

/** @returns What `pasteHTML` needs where there is no `ClipboardEvent`, as here. */
function pasting(): ClipboardEvent {
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- only passed on
	return new Event('paste') as ClipboardEvent;
}

function press(target: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
	const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ...init });
	target.dispatchEvent(event);
	return event;
}

/**
 * @returns The `data-tool` of the element that has the focus.
 */
function focusedTool(): string | undefined {
	const { activeElement } = document;
	assert(activeElement instanceof HTMLElement);
	return activeElement.dataset['tool'];
}

/**
 * @param fixture - The editor.
 * @param keys - Keys, each pressed where the focus is after the one before.
 * @returns Which tool has the focus after each.
 */
async function walk(
	fixture: ComponentFixture<RichTextEditorComponent>,
	keys: readonly string[],
): Promise<(string | undefined)[]> {
	const visited: (string | undefined)[] = [];
	for (const key of keys) {
		assert(document.activeElement);
		press(document.activeElement, key);
		// oxlint-disable-next-line eslint/no-await-in-loop -- each key follows the one before
		await fixture.whenStable();
		visited.push(focusedTool());
	}
	return visited;
}

function tool(host: HTMLElement, name: string): HTMLButtonElement {
	const button = host.querySelector<HTMLButtonElement>(`[data-tool="${name}"]`);
	assert(button);
	return button;
}

function linkField(host: HTMLElement): HTMLInputElement | null {
	return host.querySelector<HTMLInputElement>('input');
}

async function setValue(rendered: Rendered, value: RichText | null): Promise<void> {
	rendered.fixture.componentRef.setInput('value', value);
	await rendered.fixture.whenStable();
}

/**
 * @param rendered - The editor.
 * @returns What it reported last; null before the first edit.
 */
function lastChange(rendered: Rendered): RichText | null {
	return rendered.changes.at(-1) ?? null;
}

/**
 * Presses `Tab` in every list item as often as items are before it.
 *
 * @param editor - The editor, with a flat list.
 * @param count - The number of items.
 */
function nestEveryItem(editor: Editor, count: number): void {
	const positions = (): number[] => {
		const found: number[] = [];
		editor.state.doc.descendants((node, position) => {
			if (node.isText) found.push(position + 1);
		});
		return found;
	};
	for (let item = 1; item < count; item += 1) {
		for (let level = 0; level < item; level += 1) {
			editor.commands.setTextSelection(positions()[item] ?? 0);
			press(editor.view.dom, 'Tab');
		}
	}
}

function accessibleName(button: HTMLButtonElement): string {
	return button.getAttribute('aria-label') ?? button.textContent.trim();
}

/**
 * @param buttons - The buttons of the toolbar.
 * @returns Which of them `Tab` reaches.
 */
function tabStops(buttons: readonly HTMLButtonElement[]): number[] {
	return buttons.flatMap((button, at) => (button.tabIndex === 0 ? [at] : []));
}

/**
 * @param host - The editor.
 * @returns The buttons of the toolbar itself, not those of its menus.
 */
function toolbarButtons(host: HTMLElement): HTMLButtonElement[] {
	return [
		...host.querySelectorAll<HTMLButtonElement>(
			'[role="toolbar"] button:not([role^="menuitem"]):not([hidden])',
		),
	];
}

function styleTrigger(host: HTMLElement): HTMLButtonElement {
	return tool(host, 'style');
}

/**
 * @param rendered - The editor.
 * @param rendered.fixture - Its fixture.
 * @param rendered.host - Its element.
 * @param id - The style to choose in the menu.
 */
async function chooseStyle({ fixture, host }: Rendered, id: string): Promise<void> {
	styleTrigger(host).click();
	await fixture.whenStable();
	tool(host, id).click();
	await fixture.whenStable();
}

/** @returns A listener on everything around the editor, removed after the test. */
function listenOutside(): ReturnType<typeof vi.fn<(event: Event) => void>> {
	const outer = vi.fn<(event: Event) => void>();
	document.body.addEventListener('keydown', outer);
	onTestFinished(() => {
		document.body.removeEventListener('keydown', outer);
	});
	return outer;
}

/**
 * @returns A new editor's toolbar with the focus on its first button, and what presses a key there
 *   and tells where the focus is then.
 */
async function focusedToolbar(): Promise<{
	readonly buttons: readonly HTMLButtonElement[];
	readonly step: (key: string) => Promise<Element | null>;
}> {
	const { fixture, host } = await render();
	const buttons = toolbarButtons(host);
	buttons[0]?.focus();
	const step = async (key: string): Promise<Element | null> => {
		assert(document.activeElement);
		press(document.activeElement, key);
		await fixture.whenStable();
		return document.activeElement;
	};
	return { buttons, step };
}

const item = (...content: RichBlock[]): RichListItem => ({ content, type: 'listItem' });

const bold = (text: string): RichBlock => ({
	content: [{ marks: [{ type: 'bold' }], text, type: 'text' }],
	type: 'paragraph',
});

/**
 * @param editor - The editor.
 * @param text - A part of its text.
 * @returns The position of its first occurrence.
 */
function positionOf(editor: Editor, text: string): number {
	let found = -1;
	editor.state.doc.descendants((node, position) => {
		const at = node.text?.indexOf(text) ?? -1;
		if (found === -1 && at !== -1) found = position + at;
	});
	assert(found !== -1);
	return found;
}

function headline(text: string): RichBlock {
	return { attrs: { level: 1 }, content: [{ text, type: 'text' }], type: 'heading' };
}

function inList(...content: RichBlock[]): RichText {
	return doc({ content: [{ content, type: 'listItem' }], type: 'bulletList' });
}

function inQuote(...content: RichBlock[]): RichText {
	return doc({ content, type: 'blockquote' });
}

describe(RichTextEditorComponent, () => {
	it('is a named multi-line textbox', async () => {
		const { editor, fixture, host } = await render();
		fixture.componentRef.setInput('describedBy', 'hint');
		fixture.componentRef.setInput('invalid', true);
		await fixture.whenStable();

		const textbox = host.querySelector('[role="textbox"]');

		expect(textbox).toBe(editor.view.dom);
		expect(textbox?.getAttribute('aria-multiline')).toBe('true');
		expect(textbox?.getAttribute('aria-label')).toBe('Beschreibung');
		expect(textbox?.getAttribute('aria-describedby')).toBe('hint');
		expect(textbox?.getAttribute('aria-invalid')).toBe('true');
	});

	it('emits the parsed document on every edit', async () => {
		const { changes, editor } = await render();

		type(editor, 'Dachrinne');
		editor.commands.selectAll();
		editor.commands.setLink({ href: 'https://example.org' });

		expect(changes).toHaveLength(2);
		// Tiptap's `target`, `rel`, `class` and `title` are gone.
		expect(changes.at(-1)).toStrictEqual(
			doc({
				content: [
					{
						marks: [{ attrs: { href: 'https://example.org' }, type: 'link' }],
						text: 'Dachrinne',
						type: 'text',
					},
				],
				type: 'paragraph',
			}),
		);
	});

	it('emits null when the text is emptied', async () => {
		const { changes, editor } = await render(doc(paragraph('Alt')));

		editor.commands.clearContent(true);

		expect(changes).toStrictEqual([null]);
	});

	it('passes a document over the limits on, for the owner to refuse', async () => {
		const { changes, editor } = await render();

		type(editor, 'a'.repeat(10_001));

		const [change] = changes;
		assert(change);

		expect(richTextSchema.safeParse(change).success).toBe(false);
	});

	it('loads a stored document that is over the limits', async () => {
		const long = paragraph('a'.repeat(10_001));
		const { editor } = await render(doc(long));

		expect(editor.state.doc.textContent).toHaveLength(10_001);
	});

	it('keeps unsent edits against a new value while it has focus', async () => {
		const rendered = await render(doc(paragraph('Alt')));
		rendered.editor.view.focus();
		type(rendered.editor, 'Neu ');

		await setValue(rendered, doc(paragraph('Von anderswo')));

		expect(rendered.editor.state.doc.textContent).toBe('Neu Alt');
	});

	it('takes a new value while it has focus and nothing is unsent', async () => {
		const rendered = await render(doc(paragraph('Alt')));
		rendered.editor.view.focus();
		type(rendered.editor, 'Neu ');
		// The owner saved what was typed and hands it back.
		await setValue(rendered, lastChange(rendered));

		await setValue(rendered, doc(paragraph('Von anderswo')));

		expect(rendered.editor.state.doc.textContent).toBe('Von anderswo');
	});

	it('takes a new value without focus, without reporting it as an edit', async () => {
		const rendered = await render(doc(paragraph('Alt')));

		await setValue(rendered, doc(paragraph('Von anderswo')));

		expect(rendered.editor.state.doc.textContent).toBe('Von anderswo');
		expect(rendered.changes).toStrictEqual([]);
	});

	it('does not let a reload of the same value replace unsent edits', async () => {
		const rendered = await render(doc(paragraph('Alt')));
		type(rendered.editor, 'Neu ');

		await setValue(rendered, doc(paragraph('Alt')));

		expect(rendered.editor.state.doc.textContent).toBe('Neu Alt');
	});

	it('keeps text the owner has not echoed back, also without focus', async () => {
		const rendered = await render(doc(paragraph('Alt')));
		type(rendered.editor, 'Eins ');
		const saved = lastChange(rendered);
		type(rendered.editor, 'Zwei ');

		// The save of the first edit answers only now.
		await setValue(rendered, saved);

		expect(rendered.editor.state.doc.textContent).toBe('Eins Zwei Alt');
	});

	it('takes a value it had to hold back once nothing is unsent again', async () => {
		const rendered = await render(doc(paragraph('Alt')));
		type(rendered.editor, 'Neu ');
		await setValue(rendered, doc(paragraph('Von anderswo')));
		rendered.changes.length = 0;

		rendered.editor.commands.undo();
		await rendered.fixture.whenStable();

		expect(rendered.editor.state.doc.textContent).toBe('Von anderswo');
		// Only the undo itself was an edit.
		expect(rendered.changes).toStrictEqual([doc(paragraph('Alt'))]);
	});

	it('forgets a value held back when the owner echoes a later edit', async () => {
		const rendered = await render(doc(paragraph('Alt')));
		type(rendered.editor, 'Neu ');
		await setValue(rendered, doc(paragraph('Von anderswo')));
		await setValue(rendered, lastChange(rendered));

		rendered.editor.commands.undo();
		await rendered.fixture.whenStable();

		expect(rendered.editor.state.doc.textContent).toBe('Alt');
	});

	it('is emptied by null once the owner has echoed what was typed', async () => {
		const rendered = await render();
		type(rendered.editor, 'Kommentar');
		await setValue(rendered, lastChange(rendered));

		await setValue(rendered, null);

		expect(rendered.editor.state.doc.textContent).toBe('');
	});

	it('keeps the focus where it is on a click beside the text and the fields', async () => {
		const { fixture, host } = await render();
		tool(host, 'link').click();
		await fixture.whenStable();
		const mousedown = (selector: string): boolean => {
			const target = host.querySelector(selector);
			assert(target);
			const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
			target.dispatchEvent(event);
			return event.defaultPrevented;
		};

		const beside = ['.editor', 'summary', 'dt', 'kbd', 'label', '[data-link="apply"]'];

		expect(beside.filter((selector) => !mousedown(selector))).toStrictEqual([]);
		expect(['.editor__area', 'input'].filter((selector) => mousedown(selector))).toStrictEqual([]);
	});

	it('leaves arrows with a modifier to the browser', async () => {
		const { host } = await render();
		const first = styleTrigger(host);
		first.focus();

		const events = [{ altKey: true }, { ctrlKey: true }, { metaKey: true }].map((modifier) =>
			press(first, 'ArrowRight', modifier),
		);

		expect(events.filter((event) => event.defaultPrevented)).toStrictEqual([]);
		expect(document.activeElement).toBe(first);
	});

	it.each(['code', 'codeBlock'])('offers no link inside %s', async (format) => {
		const { editor, fixture, host } = await render(doc(paragraph('x = 1')));
		editor.commands.selectAll();
		tool(host, format).click();
		await fixture.whenStable();

		expect(tool(host, 'link').getAttribute('aria-disabled')).toBe('true');

		tool(host, 'link').click();
		press(editor.view.dom, 'k', { ctrlKey: true });
		await fixture.whenStable();

		expect(linkField(host)).toBeNull();
	});

	it('is emptied by null', async () => {
		const rendered = await render(doc(paragraph('Alt')));

		await setValue(rendered, null);

		expect(rendered.editor.state.doc.textContent).toBe('');
	});

	it('does not report leaving when focus moves to the toolbar', async () => {
		const { editor, host, left } = await render();
		editor.view.focus();

		tool(host, 'bold').focus();

		expect(left()).toBe(0);
	});

	it('reports leaving when focus moves outside', async () => {
		const { editor, left } = await render();
		const outside = document.createElement('button');
		document.body.append(outside);
		onTestFinished(() => {
			outside.remove();
		});
		editor.view.focus();

		outside.focus();

		expect(left()).toBe(1);
	});

	it('closes only the link form on the first Escape, keeping it from the parent', async () => {
		const { editor, fixture, host, left } = await render();
		const outer = listenOutside();
		editor.view.focus();
		press(editor.view.dom, 'k', { ctrlKey: true });
		await fixture.whenStable();
		const field = linkField(host);
		assert(field);

		expect(document.activeElement).toBe(field);

		outer.mockClear();
		press(field, 'Escape');
		await fixture.whenStable();

		expect(linkField(host)).toBeNull();
		expect(document.activeElement).toBe(editor.view.dom);
		expect(left()).toBe(0);
		expect(outer).not.toHaveBeenCalled();
	});

	it('leaves the editor on Escape, and hands the next one to the parent', async () => {
		const { editor, host, left } = await render();
		const outer = listenOutside();
		editor.view.focus();

		press(editor.view.dom, 'Escape');

		expect(document.activeElement).toBe(host);
		expect(left()).toBe(1);
		expect(outer).not.toHaveBeenCalled();

		// Already left: Escape now belongs to whatever is around.
		press(host, 'Escape');

		expect(outer).toHaveBeenCalledOnce();
	});

	it('can take the focus only while it has left the editor', async () => {
		const { editor, host } = await render();

		expect(host.hasAttribute('tabindex')).toBe(false);

		editor.view.focus();

		press(editor.view.dom, 'Escape');

		expect(host.getAttribute('tabindex')).toBe('-1');

		editor.view.focus();

		expect(host.hasAttribute('tabindex')).toBe(false);
	});

	it('refuses a javascript link with a message', async () => {
		const { changes, editor, fixture, host } = await render(doc(paragraph('Text')));
		editor.commands.selectAll();
		tool(host, 'link').click();
		await fixture.whenStable();
		const field = linkField(host);
		assert(field);

		field.value = 'javascript:alert(1)';
		press(field, 'Enter');
		await fixture.whenStable();

		expect(host.querySelector('[role="alert"]')?.textContent).toContain('mailto:');
		expect(field.getAttribute('aria-invalid')).toBe('true');
		expect(editor.getHTML()).not.toContain('<a');
		expect(changes).toStrictEqual([]);
	});

	it('links the selection, and removes the link again', async () => {
		const { changes, editor, fixture, host } = await render(doc(paragraph('Text')));
		editor.commands.selectAll();
		tool(host, 'link').click();
		await fixture.whenStable();
		const field = linkField(host);
		assert(field);

		field.value = ' mailto:beirat@example.org ';
		press(field, 'Enter');
		await fixture.whenStable();

		expect(linkField(host)).toBeNull();
		expect(editor.getHTML()).toContain('href="mailto:beirat@example.org"');
		expect(tool(host, 'link').getAttribute('aria-pressed')).toBe('true');

		tool(host, 'link').click();
		await fixture.whenStable();

		expect(linkField(host)?.value).toBe('mailto:beirat@example.org');

		host.querySelector<HTMLButtonElement>('[data-link="remove"]')?.click();

		expect(changes.at(-1)).toStrictEqual(doc(paragraph('Text')));
	});

	it('opens the link at the cursor in a new tab', async () => {
		const href = 'https://example.org/a';
		const linked = doc({
			content: [{ marks: [{ attrs: { href }, type: 'link' }], text: 'Angebot', type: 'text' }],
			type: 'paragraph',
		});
		const { editor, fixture, host } = await render(linked);
		editor.commands.setTextSelection(3);
		tool(host, 'link').click();
		await fixture.whenStable();

		const open = host.querySelector<HTMLAnchorElement>('[data-link="open"]');

		expect(open?.textContent.trim()).toBe('Öffnen');
		expect(open?.getAttribute('href')).toBe(href);
		expect(open?.target).toBe('_blank');
		// cspell:disable-next-line
		expect(open?.rel).toBe('noopener noreferrer');
	});

	it('offers nothing to open where there is no link', async () => {
		const { editor, fixture, host } = await render(doc(paragraph('Text')));
		editor.commands.selectAll();
		tool(host, 'link').click();
		await fixture.whenStable();

		expect(host.querySelector('[data-link="open"]')).toBeNull();
	});

	it('writes the address as the text when nothing is selected', async () => {
		const { editor, fixture, host } = await render();
		tool(host, 'link').click();
		await fixture.whenStable();
		const field = linkField(host);
		assert(field);

		field.value = 'https://example.org/a';
		press(field, 'Enter');

		expect(editor.getHTML()).toMatch(/<a [^>]*href="https:\/\/example.org\/a"[^>]*>https:/u);
	});

	it('links only the allowed protocols, typed or pasted as markup', async () => {
		const { editor } = await render();

		editor.commands.setContent(
			'<p><a href="javascript:alert(1)">a</a> <a href="ftp://example.org">b</a> <a href="/c">c</a></p>',
		);

		expect(editor.getHTML()).not.toContain('<a');

		editor.commands.clearContent();
		editor.commands.insertContent('ftp://example.org/x ');
		editor.commands.insertContent('javascript://example.org/%0A-alert(1) ');

		expect(editor.getHTML()).not.toContain('<a');

		editor.commands.insertContent('https://example.org ');

		expect(editor.getHTML()).toContain('href="https://example.org"');
	});

	it('drops what the format does not have', async () => {
		const { changes, editor } = await render();

		editor.commands.setContent(
			'<h4>Titel</h4><hr><table><tr><td>Zelle</td></tr></table><img src="x"><ol start="-3"><li>Punkt</li></ol>',
			{ emitUpdate: true },
		);

		const change = changes.at(-1);
		assert(change);

		expect(richTextSchema.safeParse(change).success).toBe(true);
		expect(editor.getHTML()).not.toMatch(/<(?:h4|hr|table|img)/u);
	});

	it('stops Tab before a list is nested deeper than the format allows', async () => {
		const items = Array.from({ length: 14 }, (_, index) => ({
			content: [paragraph(`Punkt ${index}`)],
			type: 'listItem' as const,
		}));
		const { changes, editor } = await render(doc({ content: items, type: 'bulletList' }));
		nestEveryItem(editor, items.length);

		const change = changes.at(-1);
		assert(change);

		expect(richTextSchema.safeParse(change).success).toBe(true);
		expect(editor.getHTML().match(/<ul>/gu)?.length).toBeGreaterThan(5);
	});

	it('submits on Ctrl+Enter without adding a line', async () => {
		const { changes, editor, submitted } = await render(doc(paragraph('Fertig')));
		editor.view.focus();

		press(editor.view.dom, 'Enter', { ctrlKey: true });

		expect(submitted()).toBe(1);
		expect(changes).toStrictEqual([]);
	});

	it('toggles a code block on Ctrl+Shift+C', async () => {
		const { changes, editor } = await render(doc(paragraph('x = 1')));

		// ProseMirror finds the letter under `Shift` by its key code, as a browser sends it.
		// oxlint-disable-next-line typescript/no-deprecated
		press(editor.view.dom, 'C', { ctrlKey: true, keyCode: 67, shiftKey: true });

		expect(changes.at(-1)?.content[0]?.type).toBe('codeBlock');
	});

	it('has a toolbar of named buttons with one tab stop', async () => {
		const { host } = await render();
		const buttons = toolbarButtons(host);
		const actions = new Set([tool(host, 'style'), tool(host, 'clear')]);
		const toggles = buttons.filter((button) => !actions.has(button));

		expect(buttons.map((button) => button.dataset['tool'])).toStrictEqual([
			'style',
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
		]);
		expect(toggles.filter((button) => !button.hasAttribute('aria-pressed'))).toStrictEqual([]);
		expect(buttons.filter((button) => !accessibleName(button))).toStrictEqual([]);
		expect(tabStops(buttons)).toStrictEqual([0]);
	});

	it('moves through the toolbar with the arrows, the tab stop along', async () => {
		const { buttons, step } = await focusedToolbar();

		await expect(step('ArrowRight')).resolves.toBe(buttons[1]);
		expect(tabStops(buttons)).toStrictEqual([1]);
		await expect(step('ArrowLeft')).resolves.toBe(buttons[0]);
		await expect(step('ArrowLeft')).resolves.toBe(buttons.at(-1));
	});

	it('jumps with End and Home, and wraps from the last button to the first', async () => {
		const { buttons, step } = await focusedToolbar();

		await expect(step('End')).resolves.toBe(buttons.at(-1));
		await expect(step('ArrowRight')).resolves.toBe(buttons[0]);
		await expect(step('End')).resolves.toBe(buttons.at(-1));
		await expect(step('Home')).resolves.toBe(buttons[0]);
	});

	it('shows the style where the cursor is in the trigger and in its menu', async () => {
		const rendered = await render();
		const { fixture, host } = rendered;
		const state = (): unknown[] => [
			styleTrigger(host).getAttribute('aria-label'),
			tool(host, 'paragraph').getAttribute('aria-checked'),
			tool(host, 'heading').getAttribute('aria-checked'),
		];

		expect(state()).toStrictEqual(['Textstil: Text', 'true', 'false']);

		await chooseStyle(rendered, 'heading');

		expect(state()).toStrictEqual(['Textstil: Überschrift', 'false', 'true']);

		// Choosing the current style again keeps it.
		await chooseStyle(rendered, 'heading');
		await fixture.whenStable();

		expect(rendered.editor.isActive('heading')).toBe(true);

		await chooseStyle(rendered, 'paragraph');

		expect(state()).toStrictEqual(['Textstil: Text', 'true', 'false']);
	});

	it('shows with aria-pressed which marks apply where the cursor is', async () => {
		const { fixture, host } = await render();

		tool(host, 'bold').click();
		await fixture.whenStable();

		expect(tool(host, 'bold').getAttribute('aria-pressed')).toBe('true');
		expect(tool(host, 'italic').getAttribute('aria-pressed')).toBe('false');
	});

	it('opens the style menu from the keyboard and moves in it', async () => {
		const { fixture, host } = await render();
		const trigger = styleTrigger(host);
		const expanded = (): string | null => trigger.getAttribute('aria-expanded');
		trigger.focus();

		expect([trigger.getAttribute('aria-haspopup'), expanded()]).toStrictEqual(['menu', 'false']);

		await expect(walk(fixture, ['ArrowDown'])).resolves.toStrictEqual(['paragraph']);
		expect(expanded()).toBe('true');
		// The arrows of the toolbar, the last two, do nothing in a menu.
		await expect(
			walk(fixture, ['ArrowDown', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'ArrowRight']),
		).resolves.toStrictEqual([
			'heading',
			'paragraph',
			'heading',
			'paragraph',
			'heading',
			'heading',
		]);
	});

	it('closes only the menu on Escape and puts the focus on its button', async () => {
		const { fixture, host, left } = await render();
		const outer = listenOutside();
		const trigger = styleTrigger(host);
		trigger.focus();

		await walk(fixture, ['ArrowUp']);
		outer.mockClear();

		await expect(walk(fixture, ['Escape'])).resolves.toStrictEqual(['style']);
		expect(trigger.getAttribute('aria-expanded')).toBe('false');
		expect(outer).not.toHaveBeenCalled();
		expect(left()).toBe(0);
	});

	it('closes a menu when the focus or a click goes elsewhere', async () => {
		const { editor, fixture, host } = await render();
		const trigger = styleTrigger(host);
		const open = async (): Promise<void> => {
			trigger.click();
			await fixture.whenStable();
		};
		const expanded = (): string | null => trigger.getAttribute('aria-expanded');

		await open();
		editor.view.focus();
		await fixture.whenStable();

		expect(expanded()).toBe('false');

		await open();
		host.querySelector('summary')?.click();
		await fixture.whenStable();

		expect(expanded()).toBe('false');

		await open();
		await open();

		expect(expanded()).toBe('false');
	});

	it.each([
		{ name: '"Text" on a list item', style: 'paragraph', value: inList(paragraph('Wort')) },
		{ name: '"Text" in a quote', style: 'paragraph', value: inQuote(paragraph('Wort')) },
		{ name: '"Überschrift" on one in a quote', style: 'heading', value: inQuote(headline('Wort')) },
		{
			name: '"Überschrift" on one in a list',
			style: 'heading',
			value: inList(paragraph('Davor'), headline('Wort')),
		},
	])('only closes the menu on choosing the current style: $name', async ({ style, value }) => {
		const rendered = await render(value);
		const { changes, editor, host } = rendered;
		editor.commands.setTextSelection(positionOf(editor, 'Wort'));

		await chooseStyle(rendered, style);

		expect(changes).toStrictEqual([]);
		expect(styleTrigger(host).getAttribute('aria-expanded')).toBe('false');
		expect(document.activeElement).toBe(editor.view.dom);
	});

	it('keeps the list on Ctrl+Alt+0 where the text is plain already', async () => {
		const { changes, editor } = await render(inList(paragraph('Wort')));

		// oxlint-disable-next-line typescript/no-deprecated
		press(editor.view.dom, '0', { altKey: true, ctrlKey: true, keyCode: 48 });

		expect(changes).toStrictEqual([]);
	});

	it('turns a code block, which shows as "Text", into text', async () => {
		const rendered = await render(
			doc({ content: [{ text: 'x', type: 'text' }], type: 'codeBlock' }),
		);

		await chooseStyle(rendered, 'paragraph');

		expect(rendered.changes.at(-1)).toStrictEqual(doc(paragraph('x')));
	});

	it('goes back to the text on a click beside the open menu, without leaving', async () => {
		const { editor, fixture, host, left } = await render();
		editor.view.focus();
		styleTrigger(host).click();
		await fixture.whenStable();

		host.querySelector('summary')?.click();
		await fixture.whenStable();

		expect(document.activeElement).toBe(editor.view.dom);
		expect(styleTrigger(host).getAttribute('aria-expanded')).toBe('false');
		expect(left()).toBe(0);
	});

	it.each([
		{ by: 'the mouse', detail: 1, to: '.ProseMirror' },
		{ by: 'the keyboard', detail: 0, to: '[data-tool="style"]' },
	])('closes the menu by its button with $by and moves on to $to', async ({ detail, to }) => {
		const { editor, fixture, host, left } = await render();
		editor.view.focus();
		const click = (): boolean =>
			styleTrigger(host).dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
		click();
		await fixture.whenStable();

		click();
		await fixture.whenStable();

		expect(document.activeElement).toBe(host.querySelector(to));
		expect(left()).toBe(0);
	});

	it('turns pasted headings of every level into the one heading', async () => {
		const { changes, editor } = await render();

		const levels = [1, 2, 3, 4, 5, 6];
		const headings = levels.map((level) => `<h${level}>Titel ${level}</h${level}>`);
		editor.view.pasteHTML(headings.join(''), pasting());

		const change = changes.at(-1);
		assert(change);

		expect(richTextSchema.safeParse(change).success).toBe(true);
		expect(change.content.map((block) => block.type)).toStrictEqual(
			Array.from({ length: 6 }, () => 'heading'),
		);
	});

	it('takes Ctrl+U from the browser, which would underline', async () => {
		const { changes, editor } = await render(doc(paragraph('Text')));
		editor.commands.selectAll();

		const event = press(editor.view.dom, 'u', { ctrlKey: true });

		expect(event.defaultPrevented).toBe(true);
		expect(changes).toStrictEqual([]);
	});

	it('drops pasted underlining', async () => {
		const { editor } = await render();

		editor.view.pasteHTML(
			'<p><u>unter</u> <span style="text-decoration: underline">so</span></p>',
			pasting(),
		);

		expect(editor.getHTML()).not.toMatch(/<u>|underline/u);
		expect(editor.schema.marks['underline']).toBeUndefined();
	});

	it('focuses the textbox on focus()', async () => {
		const { editor, fixture } = await render();

		fixture.componentInstance.focus();

		expect(document.activeElement).toBe(editor.view.dom);
	});

	describe('clearing the formatting', () => {
		const href = 'https://example.org/a';
		const link = (text: string): RichInline => ({
			marks: [{ attrs: { href }, type: 'link' }],
			text,
			type: 'text',
		});
		const inner = item(paragraph('Innen'));
		const first = item(bold('Eins'), { content: [inner], type: 'bulletList' });
		const linked: RichBlock = { content: [link('Zwei')], type: 'paragraph' };
		const second = item(linked);
		const formatted = doc(
			{ attrs: { level: 1 }, content: [link('Titel')], type: 'heading' },
			{
				content: [first, second],
				type: 'bulletList',
			},
			{
				attrs: { start: 3 },
				content: [item(paragraph('Drei')), item(paragraph('Vier'))],
				type: 'orderedList',
			},
			{
				content: [{ content: [item(paragraph('Zitiert'))], type: 'bulletList' }],
				type: 'blockquote',
			},
			{ content: [{ text: 'a = 1\nb = 2', type: 'text' }], type: 'codeBlock' },
			{
				content: [
					{ marks: [{ type: 'code' }], text: 'x = 1', type: 'text' },
					{ text: ' ', type: 'text' },
					link(href),
				],
				type: 'paragraph',
			},
		);
		// Links stay, everything else goes.
		const plain = doc(
			{ content: [link('Titel')], type: 'paragraph' },
			paragraph('Eins'),
			paragraph('Innen'),
			{ content: [link('Zwei')], type: 'paragraph' },
			paragraph('Drei'),
			paragraph('Vier'),
			paragraph('Zitiert'),
			{
				content: [
					{ text: 'a = 1', type: 'text' },
					{ type: 'hardBreak' },
					{ text: 'b = 2', type: 'text' },
				],
				type: 'paragraph',
			},
			{ content: [{ text: 'x = 1 ', type: 'text' }, link(href)], type: 'paragraph' },
		);

		/**
		 * @returns The formatted text with the formatting cleared, the cursor two letters into a word.
		 */
		async function cleared(): Promise<Rendered> {
			const rendered = await render(formatted);
			const { editor, fixture, host } = rendered;
			editor.commands.setTextSelection(positionOf(editor, 'Zwei') + 2);
			tool(host, 'clear').click();
			await fixture.whenStable();
			return rendered;
		}

		it('removes all formatting but links without a selection, the cursor staying', async () => {
			const { changes, editor } = await cleared();
			const { empty, from } = editor.state.selection;

			expect(changes.at(-1)).toStrictEqual(plain);
			expect(empty).toBe(true);
			expect(editor.state.doc.textBetween(from, from + 2)).toBe('ei');
		});

		it('brings the formatting back with one undo', async () => {
			const { changes, editor } = await cleared();
			// `undo` scrolls to the cursor, which needs a layout.
			editor.view.setProps({ handleScrollToSelection: () => true });

			editor.commands.undo();

			expect(changes.at(-1)).toStrictEqual(formatted);
		});

		it('removes only the marks of the selected text', async () => {
			const { changes, editor, fixture, host } = await render(
				doc(bold('Frist und Plan'), bold('Bleibt')),
			);
			const from = positionOf(editor, 'Frist');
			editor.commands.setTextSelection({ from, to: from + 5 });

			tool(host, 'clear').click();
			await fixture.whenStable();

			expect(changes.at(-1)).toStrictEqual(
				doc(
					{
						content: [
							{ text: 'Frist', type: 'text' },
							{ marks: [{ type: 'bold' }], text: ' und Plan', type: 'text' },
						],
						type: 'paragraph',
					},
					bold('Bleibt'),
				),
			);
		});

		it('keeps a link in the selection and removes the other marks on it', async () => {
			const marked: RichInline = {
				marks: [{ type: 'bold' }, { attrs: { href }, type: 'link' }, { type: 'italic' }],
				text: 'Angebot',
				type: 'text',
			};
			const { changes, editor, fixture, host } = await render(
				doc({ content: [marked], type: 'paragraph' }),
			);
			editor.commands.selectAll();

			tool(host, 'clear').click();
			await fixture.whenStable();

			expect(changes.at(-1)).toStrictEqual(doc({ content: [link('Angebot')], type: 'paragraph' }));
		});

		it('does not link an address that was code', async () => {
			const { changes, editor, fixture, host } = await render(
				doc({ content: [{ text: href, type: 'text' }], type: 'codeBlock' }),
			);
			editor.commands.selectAll();

			tool(host, 'clear').click();
			await fixture.whenStable();

			expect(changes.at(-1)).toStrictEqual(doc(paragraph(href)));
		});

		it('takes only the selected items out of a list', async () => {
			const items = ['Eins', 'Zwei', 'Drei'].map((text) => item(paragraph(text)));
			const { changes, editor, fixture, host } = await render(
				doc({ content: items, type: 'bulletList' }),
			);
			const from = positionOf(editor, 'Zwei');
			editor.commands.setTextSelection({ from, to: from + 4 });

			tool(host, 'clear').click();
			await fixture.whenStable();

			const around = (text: string): RichBlock => ({
				content: [item(paragraph(text))],
				type: 'bulletList',
			});

			expect(changes.at(-1)).toStrictEqual(doc(around('Eins'), paragraph('Zwei'), around('Drei')));
		});

		it('drops a mark that was chosen for the next text', async () => {
			const { editor, fixture, host } = await render();
			tool(host, 'bold').click();

			tool(host, 'clear').click();
			await fixture.whenStable();
			type(editor, 'Wort');

			expect(tool(host, 'bold').getAttribute('aria-pressed')).toBe('false');
		});
	});
});
