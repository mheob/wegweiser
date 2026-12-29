/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	ElementRef,
	inject,
	input,
	output,
	signal,
	viewChild,
} from '@angular/core';
import type { MoveTaskRequest } from '@wegweiser/shared';

import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';

/** What the move menu of a task offers. */
interface MoveTargets {
	/** The index one visible place up, or `null`. */
	readonly up: number | null;
	readonly down: number | null;
	/** The other sections; `end` is the index after their last task. */
	readonly sections: readonly {
		readonly id: string;
		readonly name: string;
		readonly end: number;
	}[];
}

/**
 * The button "Verschieben" of a task and its menu, the way to move without a pointer. It closes on
 * Escape, on a click outside, when the focus leaves it and when a task is dropped, so one menu is
 * open at a time.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		'(document:click)': 'closeOutside($event)',
		'(document:drop)': 'open.set(false)',
		'(focusout)': 'lostFocus($event)',
		'(keydown.escape)': 'escape($event)',
	},
	imports: [IconComponent, TPipe],
	selector: 'app-task-move-menu',
	styleUrl: './task-move-menu.css',
	templateUrl: './task-move-menu.html',
})
class TaskMoveMenuComponent {
	public readonly taskId = input.required<string>();
	public readonly targets = input.required<MoveTargets>();
	/** Another move is not loaded yet: the menu opens, but nothing in it does anything. */
	public readonly blocked = input(false);
	public readonly chosen = output<MoveTaskRequest>();

	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly button = viewChild.required<ElementRef<HTMLElement>>('button');
	protected readonly open = signal(false);
	protected readonly steps = computed(() => {
		const { down, up } = this.targets();
		return [
			{ index: up, key: 'tasks.move.up' as const },
			{ index: down, key: 'tasks.move.down' as const },
		].flatMap(({ index, key }) => (index === null ? [] : [{ index, key }]));
	});

	protected toggle(): void {
		this.open.update((open) => !open);
	}

	protected choose(to: MoveTaskRequest): void {
		if (this.blocked()) return;
		this.close();
		this.chosen.emit(to);
	}

	protected escape(event: Event): void {
		if (!this.open()) return;
		event.stopPropagation();
		this.close();
	}

	protected lostFocus({ relatedTarget }: FocusEvent): void {
		// Without a new focus, for example a click in Safari, `closeOutside` decides.
		if (relatedTarget !== null && !this.holds(relatedTarget)) this.open.set(false);
	}

	protected closeOutside({ target }: Event): void {
		if (!this.holds(target)) this.open.set(false);
	}

	/** Closes the menu; the focus goes back to its button. */
	private close(): void {
		this.open.set(false);
		this.button().nativeElement.focus();
	}

	private holds(target: EventTarget | null): boolean {
		return target instanceof Node && this.host.nativeElement.contains(target);
	}
}

export type { MoveTargets };
export { TaskMoveMenuComponent };
