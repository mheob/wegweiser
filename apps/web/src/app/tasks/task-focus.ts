/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	afterNextRender,
	DestroyRef,
	effect,
	ElementRef,
	inject,
	Injectable,
	Injector,
	untracked,
} from '@angular/core';

/** What the ids of rows and cards start with; the task follows. */
const ROW = 'task-row-';
/** The index of the last entry, for `at`. */
const LAST = -1;

/** What `watch` follows. */
interface Watched {
	/** Changes with every load. */
	readonly loaded: () => unknown;
	/** The ids of the tasks that are shown. */
	readonly shown: () => readonly string[];
	/** The id of what takes the focus when no task can, and no field for a new one. */
	readonly fallback?: string;
}

/**
 * The keyboard focus among the tasks of one view, by the ids that list and board share:
 * `task-row-`, `task-check-`, `task-link-` and `task-move-` with the task, `task-found-`
 * with a sub-task that is named in its row, `task-new-` with the section. Provide it in the
 * component that shows the tasks.
 */
@Injectable()
export class TaskFocus {
	private readonly destroyRef = inject(DestroyRef);
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly injector = inject(Injector);

	/**
	 * Keeps the focus through every load and every change of the tasks that are shown. Call it in the
	 * constructor of the component.
	 *
	 * @param watched - What to follow.
	 * @param watched.fallback - What takes the focus when no task can.
	 * @param watched.loaded - What changes with every load.
	 * @param watched.shown - The tasks that are shown.
	 */
	public watch({ fallback, loaded, shown }: Watched): void {
		effect(() => {
			loaded();
			untracked(() => {
				this.keep();
			});
		});
		// Whichever view started the change: the one that is shown moves the focus on.
		effect(() => {
			const staying = new Set(shown());
			untracked(() => {
				// A task that stays may still move to another group.
				this.keep();
				this.follow(staying, fallback);
			});
		});
	}

	/**
	 * A load may move tasks in the page, and the focus gets lost on the way: it goes back to where it
	 * was, or to the link of the row when its control is gone. Call it before the page shows the load.
	 */
	private keep(): void {
		const focused = document.activeElement;
		if (focused === null || focused.id === '' || !this.host.nativeElement.contains(focused)) return;
		const row = focused.closest(`[id^="${ROW}"]`)?.id.slice(ROW.length);
		this.recover(focused.id, row === undefined ? undefined : `task-link-${row}`);
	}

	/**
	 * @param id - What takes the focus after the next render, if nothing else has it then.
	 * @param fallback - What takes it when that is gone.
	 */
	public recover(id: string, fallback?: string): void {
		// An answer may arrive after the view is gone, for example when the other one is shown.
		if (this.destroyRef.destroyed) return;
		afterNextRender(
			() => {
				if (document.activeElement !== document.body) return;
				const control = this.element(id);
				if (control !== null) control.focus();
				else if (fallback !== undefined) this.element(fallback)?.focus();
			},
			{ injector: this.injector },
		);
	}

	/**
	 * Call it before the page shows other tasks than now. If the focus is in one that goes, it moves on
	 * to the tick box or link of the next one that stays, of the one before, or to the field for a new
	 * task of the section.
	 *
	 * @param staying - The ids of the tasks that are shown from now on.
	 * @param fallback - The id of what takes the focus without any of these.
	 */
	private follow(staying: ReadonlySet<string>, fallback?: string): void {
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
		// The box comes before the link; a task that the person may only read has none.
		const control = near?.querySelector('[id^="task-check-"], [id^="task-link-"]') ?? field;
		const next = control?.id ?? fallback;
		if (next !== undefined) this.recover(next);
	}

	private element(id: string): HTMLElement | null {
		return this.host.nativeElement.querySelector<HTMLElement>(`#${id}`);
	}
}
