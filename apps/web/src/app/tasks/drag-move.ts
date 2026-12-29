/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
/* oxlint-disable max-classes-per-file -- the two directives are one pair */
import { DOCUMENT } from '@angular/common';
import { Directive, ElementRef, inject, input, output, signal } from '@angular/core';

/** The type of a dragged task, so a zone takes nothing else. */
const TASK_TYPE = 'application/x-wegweiser-task';

/** What `findIndex` answers without a match. */
const NOT_FOUND = -1;
/** The index of the last entry, for `at`. */
const LAST = -1;

/** What travels with a drag. The name is for the messages, also when the task is gone meanwhile. */
interface DraggedTask {
	readonly id: string;
	readonly name: string;
}

/** A task dropped on a zone. */
interface TaskDrop {
	readonly task: DraggedTask;
	/** The task it was dropped before; `null` means the end. */
	readonly before: string | null;
}

/**
 * @param text - What the drag carries.
 * @returns The task, or `null` when the text is not one.
 */
function parseTask(text: string): DraggedTask | null {
	try {
		const value: unknown = JSON.parse(text);
		if (typeof value !== 'object' || value === null) return null;
		if (!('id' in value) || !('name' in value)) return null;
		const { id, name } = value;
		return typeof id === 'string' && typeof name === 'string' ? { id, name } : null;
	} catch {
		return null;
	}
}

/**
 * Puts the task on a drag that starts at its grip.
 *
 * @param event - The `dragstart` on the grip.
 * @param task - The task.
 * @param task.id - Its id.
 * @param task.name - Its name.
 * @param element - Its row or card, shown under the pointer.
 */
function carry(event: DragEvent, { id, name }: DraggedTask, element: HTMLElement): void {
	const { dataTransfer } = event;
	if (dataTransfer === null) return;
	dataTransfer.clearData();
	dataTransfer.setData(TASK_TYPE, JSON.stringify({ id, name }));
	dataTransfer.effectAllowed = 'move';
	const { left, top } = element.getBoundingClientRect();
	dataTransfer.setDragImage(element, event.clientX - left, event.clientY - top);
}

/**
 * @param items - The tasks of a zone, from top to bottom.
 * @param clientY - The height of the pointer.
 * @returns The first task whose middle is below the pointer.
 */
function itemAfter(items: readonly HTMLElement[], clientY: number): HTMLElement | null {
	return (
		items.find((item) => {
			const { height, top } = item.getBoundingClientRect();
			return top + height / 2 > clientY;
		}) ?? null
	);
}

/**
 * @param items - The tasks of a zone.
 * @param id - The dragged task.
 * @param next - The task it would go before, or `null` for the end.
 * @returns Whether it is there already: before itself or before the one that follows it.
 */
function staysPut(items: readonly HTMLElement[], id: string, next: HTMLElement | null): boolean {
	const own = items.findIndex((item) => item.dataset['task'] === id);
	if (own === NOT_FOUND) return false;
	const at = next === null ? items.length : items.indexOf(next);
	return at === own || at === own + 1;
}

/**
 * Makes a row or card of a task draggable by its grip, an element inside with `data-drag-grip` and
 * `draggable="true"`. Only the grip drags, so the text of the task can still be selected. Links
 * inside are not dragged: dropped on the page they would open. `null` turns it off, for whoever may
 * not write.
 */
@Directive({
	host: {
		'(dragend)': 'dragging.set(false)',
		'(dragstart)': 'start($event)',
		'[attr.data-dragging]': "dragging() ? '' : null",
		'[attr.data-task]': 'appDragTask()?.id ?? null',
	},
	selector: '[appDragTask]',
})
class DragTaskDirective {
	public readonly appDragTask = input.required<DraggedTask | null>();

	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	protected readonly dragging = signal(false);

	protected start(event: DragEvent): void {
		const task = this.appDragTask();
		const { target } = event;
		// Selected text is dragged as a text node: that stays as it is.
		if (task === null || !(target instanceof Element)) return;
		if (target.closest('[data-drag-grip]') !== null) {
			carry(event, task, this.host.nativeElement);
			this.dragging.set(true);
		} else if (target.closest('a') !== null) {
			event.preventDefault();
		}
	}
}

/**
 * Takes dragged tasks, for one section or column. While a task is over it, the zone has
 * `data-drop-over` and, where the position counts, a line `.drop-line` where the task would go; both
 * are styled in `styles.css`. Anything that is not a task is left to the browser.
 */
@Directive({
	host: {
		'(dragenter)': 'over($event)',
		'(dragleave)': 'leave($event)',
		'(dragover)': 'over($event)',
		'(drop)': 'drop($event)',
		'[attr.data-drop-over]': "marked() ? '' : null",
		'[style.position]': "'relative'",
	},
	selector: '[appDropTasks]',
})
class DropTasksDirective {
	/** Whether tasks are taken now. */
	public readonly appDropTasks = input.required<boolean>();
	/** Whether the place within the zone counts; otherwise only tasks of other zones are taken. */
	public readonly dropByPosition = input(true);
	public readonly taskDrop = output<TaskDrop>();

	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly document = inject(DOCUMENT);
	private line: HTMLElement | null = null;
	protected readonly marked = signal(false);

	protected over(event: DragEvent): void {
		const { dataTransfer } = event;
		if (dataTransfer === null || !this.accepts(dataTransfer)) {
			this.clear();
			return;
		}
		event.preventDefault();
		dataTransfer.dropEffect = 'move';
		this.marked.set(true);
		if (this.dropByPosition()) this.drawLine(event.clientY);
	}

	protected leave(event: DragEvent): void {
		const { relatedTarget } = event;
		if (relatedTarget instanceof Node && this.host.nativeElement.contains(relatedTarget)) return;
		this.clear();
	}

	protected drop(event: DragEvent): void {
		const { dataTransfer } = event;
		this.clear();
		if (dataTransfer === null || !this.accepts(dataTransfer)) return;
		event.preventDefault();
		const task = parseTask(dataTransfer.getData(TASK_TYPE));
		if (task === null) return;
		if (!this.dropByPosition()) {
			this.taskDrop.emit({ before: null, task });
			return;
		}
		this.emitAt(task, event.clientY);
	}

	private emitAt(task: DraggedTask, clientY: number): void {
		const items = this.items();
		const next = itemAfter(items, clientY);
		if (!staysPut(items, task.id, next)) {
			this.taskDrop.emit({ before: next?.dataset['task'] ?? null, task });
		}
	}

	private accepts(transfer: DataTransfer): boolean {
		return (
			this.appDropTasks() &&
			transfer.types.includes(TASK_TYPE) &&
			(this.dropByPosition() || this.host.nativeElement.querySelector('[data-dragging]') === null)
		);
	}

	private items(): HTMLElement[] {
		return [...this.host.nativeElement.querySelectorAll<HTMLElement>('[data-task]')];
	}

	private drawLine(clientY: number): void {
		const items = this.items();
		const next = itemAfter(items, clientY);
		const edge =
			next === null
				? items.at(LAST)?.getBoundingClientRect().bottom
				: next.getBoundingClientRect().top;
		// An empty zone has its outline only.
		if (edge === undefined) return;
		const line = this.line ?? this.createLine();
		line.hidden = false;
		line.style.top = `${String(edge - this.host.nativeElement.getBoundingClientRect().top)}px`;
	}

	private createLine(): HTMLElement {
		const line = this.document.createElement('div');
		line.className = 'drop-line';
		line.setAttribute('aria-hidden', 'true');
		this.host.nativeElement.append(line);
		this.line = line;
		return line;
	}

	private clear(): void {
		this.marked.set(false);
		if (this.line !== null) this.line.hidden = true;
	}
}

export type { DraggedTask, TaskDrop };
export { DragTaskDirective, DropTasksDirective };
