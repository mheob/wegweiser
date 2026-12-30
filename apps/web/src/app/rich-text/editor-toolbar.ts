/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { ElementRef } from '@angular/core';
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	inject,
	input,
	output,
	signal,
	viewChild,
	viewChildren,
} from '@angular/core';

import { TPipe } from '#/i18n/t-pipe';
import { BUTTONS, STYLES, type Tool } from '#/rich-text/editor-setup';
import { IconComponent } from '#/ui/icon';
import type { IconName } from '#/ui/icon-names';

const ICONS: Readonly<Record<Tool, IconName>> = {
	bold: 'bold',
	bulletList: 'list-bullet',
	clear: 'clear-format',
	code: 'code',
	codeBlock: 'code-block',
	heading: 'heading',
	italic: 'italic',
	link: 'link',
	orderedList: 'list-numbered',
	paragraph: 'text',
	quote: 'quote',
	strike: 'strikethrough',
};

type Menu = 'style' | 'more';
/** What `Tab` can reach: the menu of the text styles, a button, the menu of the other buttons. */
type Stop = 'style' | 'more' | (typeof BUTTONS)[number];

/** The last one, for `at`. */
const LAST = -1;

/** Makes the ids of each toolbar's menus its own. */
const TOOLBARS = { count: 0 };

function isMenuItem(target: EventTarget | null): target is HTMLElement {
	return (
		target instanceof HTMLElement && (target.getAttribute('role') ?? '').startsWith('menuitem')
	);
}

/**
 * @param key - A pressed key.
 * @param focus - Where the focus is, among how many elements.
 * @param arrows - The key back and the key forward.
 * @returns Where the key takes the focus; none for another key.
 */
function stepTo(
	key: string,
	focus: { readonly at: number; readonly count: number },
	arrows: readonly [string, string],
): number | undefined {
	const { at, count } = focus;
	const [back, forward] = arrows;
	const steps: Readonly<Partial<Record<string, number>>> = {
		End: count - 1,
		Home: 0,
		[back]: (at + count - 1) % count,
		[forward]: (at + 1) % count,
	};
	return steps[key];
}

/**
 * @param width - The width of the row.
 * @param style - The width of the menu of the text styles.
 * @param step - The width of a button and the space before it.
 * @returns How many buttons fit; with fewer than all, the menu of the others takes the place of one.
 */
function fitting(width: number, style: number, step: number): number {
	const all = BUTTONS.length;
	// Without a width there is no layout to fit into.
	if (width === 0 || style + all * step <= width) return all;
	return Math.max(0, Math.floor((width - style - step) / step));
}

/**
 * The formatting buttons in one row: the menu of the text styles, then as many buttons as fit, the
 * others in a menu at the end. One tab stop, the arrows, `Home` and `End` move within.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	// On the component, so that a click between the buttons does not take the focus either.
	host: {
		'(document:click)': 'clickAway($event)',
		'(focusout)': 'focusAway($event)',
		'(keydown)': 'move($event)',
		'(mousedown)': 'keepFocus($event)',
	},
	imports: [IconComponent, TPipe],
	selector: 'app-editor-toolbar',
	styleUrl: './editor-toolbar.css',
	templateUrl: './editor-toolbar.html',
})
export class EditorToolbarComponent {
	/** The tools that apply where the cursor is. */
	public readonly pressed = input.required<ReadonlySet<Tool>>();
	/** The tools that cannot apply there; they stay reachable, and say so. */
	public readonly unavailable = input<ReadonlySet<Tool>>(new Set());
	public readonly chosen = output<Tool>();
	/** A menu was closed with the mouse: the focus belongs in the text again. */
	public readonly dismissed = output();

	private readonly bar = viewChild.required<ElementRef<HTMLElement>>('bar');
	private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
	private readonly more = viewChild.required<ElementRef<HTMLButtonElement>>('more');
	private readonly styleMenu = viewChild.required<ElementRef<HTMLElement>>('styleMenu');
	private readonly moreMenu = viewChild.required<ElementRef<HTMLElement>>('moreMenu');
	private readonly elements = viewChildren<ElementRef<HTMLButtonElement>>('button');

	protected readonly id = `editor-toolbar-${(TOOLBARS.count += 1)}`;
	protected readonly styles = STYLES.map((id) => ({
		icon: ICONS[id],
		id,
		key: `editor.tool.${id}` as const,
	}));
	protected readonly buttons = BUTTONS.map((id) => ({
		icon: ICONS[id],
		id,
		key: `editor.tool.${id}` as const,
		toggles: id !== 'clear',
	}));

	/** The style where the cursor is; plain text also where neither applies, as in code. */
	protected readonly style = computed(() => {
		const id = this.pressed().has('heading') ? 'heading' : 'paragraph';
		return { id, key: `editor.tool.${id}` as const };
	});
	/** How many of the buttons fit into the row. */
	protected readonly visible = signal<number>(BUTTONS.length);
	protected readonly open = signal<Menu | null>(null);
	/** Where the focus was last. */
	protected readonly current = signal<Stop>('style');
	private readonly stops = computed((): readonly Stop[] => {
		const shown = BUTTONS.slice(0, this.visible());
		return ['style', ...shown, ...(shown.length < BUTTONS.length ? ['more' as const] : [])];
	});
	/** What `Tab` reaches: where the focus was, or what took that in. */
	protected readonly stop = computed((): Stop => {
		const current = this.current();
		const stops = this.stops();
		if (stops.includes(current)) return current;
		return current === 'more' ? (stops.at(LAST) ?? 'style') : 'more';
	});

	/** The width of a button, kept for when none is shown. */
	private buttonWidth = 0;

	public constructor() {
		const destroyed = inject(DestroyRef);
		afterNextRender(() => {
			this.fit();
			// Not in a test DOM, which has no layout either.
			if (typeof ResizeObserver === 'undefined') return;
			const observer = new ResizeObserver(() => {
				this.fit();
			});
			// The trigger too: its text grows with the font and the text size.
			observer.observe(this.bar().nativeElement);
			observer.observe(this.trigger().nativeElement);
			destroyed.onDestroy(() => {
				observer.disconnect();
			});
		});
	}

	protected choose(tool: Tool): void {
		if (!this.unavailable().has(tool)) this.chosen.emit(tool);
	}

	/**
	 * A choice in a menu. The focus goes to the menu's button first: it must not be on an item that
	 * disappears.
	 *
	 * @param tool - What was chosen.
	 */
	protected pick(tool: Tool): void {
		if (this.unavailable().has(tool)) return;
		this.close();
		this.chosen.emit(tool);
	}

	protected toggle(menu: Menu, event: MouseEvent): void {
		if (this.open() !== menu) {
			this.show(menu, menu === 'style' && this.style().id === 'heading' ? 1 : 0);
			// `detail` counts the clicks of a mouse; a click by key has none.
		} else if (event.detail > 0) this.dismiss();
		else this.close();
	}

	protected move(event: KeyboardEvent): void {
		// With a modifier the keys are the browser's: `Alt` and an arrow go back and forth.
		if (event.altKey || event.ctrlKey || event.metaKey) return;
		// From the menu's button, `Tab` goes on as it would.
		if (isMenuItem(event.target) && event.key === 'Tab') this.close();
		else if (isMenuItem(event.target)) this.moveInMenu(event, event.target);
		else if (!this.openOrClose(event)) this.moveInRow(event);
	}

	/**
	 * A click must not take the focus, so the selection in the text stays where it is.
	 *
	 * @param event - The `mousedown`.
	 */
	protected keepFocus(event: Event): void {
		event.preventDefault();
	}

	protected focusAway(event: FocusEvent): void {
		if (!this.belongsToOpen(event.relatedTarget)) this.open.set(null);
	}

	/**
	 * A click beside the menu that leaves the focus in it, as beside the text in the editor.
	 *
	 * @param event - A click anywhere.
	 */
	protected clickAway(event: Event): void {
		const menu = this.open();
		if (!menu || this.belongsToOpen(event.target)) return;
		if (this.belongsToOpen(document.activeElement)) this.dismiss();
		else this.open.set(null);
	}

	/**
	 * @param event - A key on the row.
	 * @returns Whether it opened or closed a menu.
	 */
	private openOrClose(event: KeyboardEvent): boolean {
		const menu = this.menuOf(event.target);
		const opens = menu !== null && (event.key === 'ArrowDown' || event.key === 'ArrowUp');
		const closes = event.key === 'Escape' && this.open() !== null;
		if (!opens && !closes) return false;
		event.preventDefault();
		// `Escape` closes the menu only, not the editor or what is around it.
		event.stopPropagation();
		if (opens) this.show(menu, event.key === 'ArrowDown' ? 0 : LAST);
		else this.close();
		return true;
	}

	private moveInRow(event: KeyboardEvent): void {
		const stops = this.stops();
		const at = stops.indexOf(this.stop());
		const index = stepTo(event.key, { at, count: stops.length }, ['ArrowLeft', 'ArrowRight']);
		if (index === undefined) return;
		event.preventDefault();
		const next = stops[index] ?? 'style';
		this.current.set(next);
		this.elementOf(next).focus();
	}

	private moveInMenu(event: KeyboardEvent, item: HTMLElement): void {
		const items = [...(item.parentElement?.querySelectorAll('button') ?? [])];
		const at = items.findIndex((other) => other.isSameNode(item));
		const next = stepTo(event.key, { at, count: items.length }, ['ArrowUp', 'ArrowDown']);
		// The arrows of the row mean nothing here.
		const taken = ['ArrowLeft', 'ArrowRight', 'Escape'].includes(event.key);
		if (next === undefined && !taken) return;
		event.preventDefault();
		// `Escape` closes the menu only, not the editor or what is around it.
		event.stopPropagation();
		if (next !== undefined) items[next]?.focus();
		else if (event.key === 'Escape') this.close();
	}

	/**
	 * @param menu - The menu to open.
	 * @param item - Which of its items takes the focus; negative counts from the end.
	 */
	private show(menu: Menu, item: number): void {
		const { nativeElement } = menu === 'style' ? this.styleMenu() : this.moreMenu();
		this.current.set(menu);
		this.open.set(menu);
		// Shown at once, or its item could not take the focus.
		nativeElement.hidden = false;
		[...nativeElement.querySelectorAll('button')].at(item)?.focus();
	}

	/** Closes the open menu, the focus leaving it first: a hidden element cannot keep it. */
	private dismiss(): void {
		this.dismissed.emit();
		this.open.set(null);
	}

	/** Closes the open menu and puts the focus on its button. */
	private close(): void {
		const menu = this.open();
		if (!menu) return;
		this.elementOf(menu).focus();
		this.open.set(null);
	}

	private elementOf(stop: Stop): HTMLButtonElement {
		if (stop === 'style') return this.trigger().nativeElement;
		if (stop === 'more') return this.more().nativeElement;
		// oxlint-disable-next-line typescript/no-non-null-assertion -- one element per button
		return this.elements()[BUTTONS.indexOf(stop)].nativeElement;
	}

	private menuOf(target: EventTarget | null): Menu | null {
		if (target === this.trigger().nativeElement) return 'style';
		return target === this.more().nativeElement ? 'more' : null;
	}

	/**
	 * @param target - Where the focus or a click went.
	 * @returns Whether that is the open menu or its button.
	 */
	private belongsToOpen(target: EventTarget | null): boolean {
		const menu = this.open();
		if (!menu || !(target instanceof Node)) return false;
		const panel = menu === 'style' ? this.styleMenu() : this.moreMenu();
		if (panel.nativeElement.contains(target)) return true;
		return this.elementOf(menu).contains(target);
	}

	/** Counts how many buttons the row holds. */
	private fit(): void {
		const bar = this.bar().nativeElement;
		const next = fitting(
			bar.getBoundingClientRect().width,
			this.trigger().nativeElement.getBoundingClientRect().width,
			this.step(),
		);
		if (next === this.visible()) return;
		this.keepFocusInRow(next);
		this.visible.set(next);
	}

	/** @returns The width of a button and the space before it. */
	private step(): number {
		const shown = [...this.elements(), this.more()]
			.map(({ nativeElement }) => nativeElement.getBoundingClientRect().width)
			.find((width) => width > 0);
		this.buttonWidth = shown ?? this.buttonWidth;
		// A length with its unit, or `normal`: `Number` reads neither.
		// oxlint-disable-next-line unicorn/prefer-number-coercion
		const gap = Number.parseFloat(getComputedStyle(this.bar().nativeElement).columnGap);
		return this.buttonWidth + (Number.isNaN(gap) ? 0 : gap);
	}

	/**
	 * Moves the focus off what is about to disappear, before it does: the focus would leave the editor.
	 *
	 * @param visible - How many buttons will be shown.
	 */
	private keepFocusInRow(visible: number): void {
		const active = document.activeElement;
		const at = this.elements().findIndex(({ nativeElement }) => nativeElement.isSameNode(active));
		const inMore =
			this.more().nativeElement.isSameNode(active) ||
			this.moreMenu().nativeElement.contains(active);
		if (!inMore && at < visible) return;
		const all = visible >= BUTTONS.length;
		const target = this.elementOf(all ? (BUTTONS.at(LAST) ?? 'style') : 'more');
		target.hidden = false;
		this.open.set(null);
		target.focus();
	}
}
