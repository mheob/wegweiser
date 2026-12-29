/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	afterNextRender,
	DestroyRef,
	ElementRef,
	inject,
	Injectable,
	Injector,
} from '@angular/core';

/** What the ids of rows and cards start with; the task follows. */
const ROW = 'task-row-';
/** The index of the last entry, for `at`. */
const LAST = -1;

/**
 * The keyboard focus among the tasks of one view, by the ids that list and board share:
 * `task-row-`, `task-check-`, `task-link-` and `task-move-` with the task, `task-new-` with the
 * section. Provide it in the component that shows the tasks.
 */
@Injectable()
export class TaskFocus {
	private readonly destroyRef = inject(DestroyRef);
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
		// An answer may arrive after the view is gone, for example when the other one is shown.
		if (this.destroyRef.destroyed) return;
		afterNextRender(
			() => {
				if (document.activeElement === document.body) this.element(id)?.focus();
			},
			{ injector: this.injector },
		);
	}

	/**
	 * Call it before the page shows other tasks than now. If the focus is in one that goes, it moves on
	 * to the next tick box that stays, the one before, or the field for a new task of the section.
	 *
	 * @param staying - The ids of the tasks that are shown from now on.
	 */
	public follow(staying: ReadonlySet<string>): void {
		const row = document.activeElement?.closest(`[id^="${ROW}"]`) ?? null;
		if (row === null || !this.host.nativeElement.contains(row)) return;
		if (staying.has(row.id.slice(ROW.length))) return;
		const rows = [...this.host.nativeElement.querySelectorAll(`[id^="${ROW}"]`)];
		const own = rows.indexOf(row);
		const near =
			rows.slice(own).find(({ id }) => staying.has(id.slice(ROW.length))) ??
			rows
				.slice(0, own)
				.filter(({ id }) => staying.has(id.slice(ROW.length)))
				.at(LAST);
		const field = row.closest('section')?.querySelector('[id^="task-new-"]');
		const next = near === undefined ? field?.id : `task-check-${near.id.slice(ROW.length)}`;
		if (next !== undefined) this.recover(next);
	}

	private element(id: string): HTMLElement | null {
		return this.host.nativeElement.querySelector<HTMLElement>(`#${id}`);
	}
}
