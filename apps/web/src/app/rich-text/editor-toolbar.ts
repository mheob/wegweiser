/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	type ElementRef,
	input,
	output,
	signal,
	viewChildren,
} from '@angular/core';

import { TPipe } from '#/i18n/t-pipe';
import { TOOLS, type Tool } from '#/rich-text/editor-setup';
import { IconComponent } from '#/ui/icon';
import type { IconName } from '#/ui/icon-names';

/** The icon of each tool; the text styles show their name instead. */
const ICONS: Readonly<Partial<Record<Tool, IconName>>> = {
	bold: 'bold',
	bulletList: 'list-bullet',
	code: 'code',
	codeBlock: 'code-block',
	italic: 'italic',
	link: 'link',
	orderedList: 'list-numbered',
	quote: 'quote',
	strike: 'strikethrough',
	underline: 'underline',
};

/** The formatting buttons: one tab stop, the arrows, `Home` and `End` move within. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	// On the component, so that a click between the buttons does not take the focus either.
	host: { '(keydown)': 'move($event)', '(mousedown)': 'keepFocus($event)' },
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

	private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('button');
	/** The button that `Tab` reaches. */
	protected readonly current = signal(0);
	protected readonly tools = TOOLS.map((id) => ({
		icon: ICONS[id],
		id,
		key: `editor.tool.${id}` as const,
	}));

	protected move(event: KeyboardEvent): void {
		// With a modifier the keys are the browser's: `Alt` and an arrow go back and forth.
		if (event.altKey || event.ctrlKey || event.metaKey) return;
		const count = TOOLS.length;
		const steps: Readonly<Partial<Record<string, number>>> = {
			ArrowLeft: (this.current() + count - 1) % count,
			ArrowRight: (this.current() + 1) % count,
			End: count - 1,
			Home: 0,
		};
		const next = steps[event.key];
		if (next === undefined) return;
		event.preventDefault();
		this.current.set(next);
		this.buttons()[next]?.nativeElement.focus();
	}

	protected choose(tool: Tool): void {
		if (!this.unavailable().has(tool)) this.chosen.emit(tool);
	}

	/**
	 * A click must not take the focus, so the selection in the text stays where it is.
	 *
	 * @param event - The `mousedown`.
	 */
	protected keepFocus(event: Event): void {
		event.preventDefault();
	}
}
