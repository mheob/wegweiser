/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM and document types are mutable */
/* oxlint-disable eslint/no-script-url -- the addresses the editor has to refuse */
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { Editor } from '@tiptap/core';
import { richTextSchema, type RichBlock, type RichText } from '@wegweiser/shared';
import { assert, describe, expect, it, onTestFinished, vi } from 'vite-plus/test';

import { RichTextEditorComponent } from '#/rich-text/rich-text-editor';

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

function press(target: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
	const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ...init });
	target.dispatchEvent(event);
	return event;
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

function toolbarButtons(host: HTMLElement): HTMLButtonElement[] {
	return [...host.querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')];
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
		const first = tool(host, 'paragraph');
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

	it('has a toolbar of named toggle buttons with one tab stop', async () => {
		const { host } = await render();
		const buttons = toolbarButtons(host);

		expect(buttons).toHaveLength(14);
		expect(buttons.filter((button) => !button.hasAttribute('aria-pressed'))).toStrictEqual([]);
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

	it('shows with aria-pressed what applies where the cursor is', async () => {
		const { fixture, host } = await render();

		tool(host, 'heading2').click();
		tool(host, 'bold').click();
		await fixture.whenStable();

		expect(tool(host, 'heading2').getAttribute('aria-pressed')).toBe('true');
		expect(tool(host, 'bold').getAttribute('aria-pressed')).toBe('true');
		expect(tool(host, 'paragraph').getAttribute('aria-pressed')).toBe('false');
	});

	it('focuses the textbox on focus()', async () => {
		const { editor, fixture } = await render();

		fixture.componentInstance.focus();

		expect(document.activeElement).toBe(editor.view.dom);
	});
});
