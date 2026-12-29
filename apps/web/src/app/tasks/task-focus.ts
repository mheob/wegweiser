/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { afterNextRender, ElementRef, inject, Injectable, Injector } from '@angular/core';

/**
 * The keyboard focus among the tasks of one view, by the ids that list and board share:
 * `task-row-`, `task-check-`, `task-link-` and `task-move-` with the task, `task-new-` with the
 * section. Provide it in the component that shows the tasks.
 */
@Injectable()
export class TaskFocus {
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly injector = inject(Injector);

	/**
	 * A load may move tasks in the page, and the focus gets lost on the way: it goes back to where it
	 * was. Call it before the page shows the load.
	 */
	public keep(): void {
		const focused = document.activeElement;
		if (focused === null || focused.id === '' || !this.host.nativeElement.contains(focused)) return;
		this.recover(focused.id);
	}

	/**
	 * @param id - What takes the focus after the next render, if nothing else has it then.
	 */
	public recover(id: string): void {
		this.afterRender(() => {
			if (document.activeElement === document.body) this.focus(id);
		});
	}

	/**
	 * A task is about to leave the view. If the focus is in it, it goes on to the next tick box, the
	 * one before, or the field for a new task of the section.
	 *
	 * @param taskId - The task, still shown.
	 * @param sectionId - Its section.
	 */
	public leave(taskId: string, sectionId: string | null): void {
		const row = this.element(`task-row-${taskId}`);
		if (row?.contains(document.activeElement) !== true) return;
		const boxes = [...this.host.nativeElement.querySelectorAll('[id^="task-check-"]')].map(
			({ id }) => id,
		);
		const own = boxes.indexOf(`task-check-${taskId}`);
		const near: readonly (string | undefined)[] = [boxes[own + 1], boxes[own - 1]];
		const next = near.find((id) => id !== undefined) ?? `task-new-${String(sectionId)}`;
		this.afterRender(() => {
			this.focus(next);
		});
	}

	private afterRender(action: () => void): void {
		afterNextRender(action, { injector: this.injector });
	}

	private element(id: string): HTMLElement | null {
		return this.host.nativeElement.querySelector<HTMLElement>(`#${id}`);
	}

	private focus(id: string): void {
		this.element(id)?.focus();
	}
}
