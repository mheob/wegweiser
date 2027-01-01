/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	ElementRef,
	inject,
	Injector,
	input,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import type { ProjectDetail } from '@wegweiser/shared';

import { TPipe } from '#/i18n/t-pipe';
import { ColumnChooserComponent } from '#/projects/column-chooser';
import { ProjectViewSettings, shownSort } from '#/tasks/project-view-settings';
import { SHOWS, SORTS, ViewSettings } from '#/tasks/view-settings';
import { IconComponent } from '#/ui/icon';

/** Order, filter and columns of the tasks of a project, for the list and the board. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [ColumnChooserComponent, IconComponent, TPipe],
	selector: 'app-task-toolbar',
	styleUrl: './task-toolbar.css',
	templateUrl: './task-toolbar.html',
})
export class TaskToolbarComponent {
	public readonly project = input.required<ProjectDetail>();

	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly injector = inject(Injector);
	private readonly projectView = inject(ProjectViewSettings);
	protected readonly view = inject(ViewSettings);

	private readonly columnsButton = viewChild<ElementRef<HTMLElement>>('columnsButton');
	/** The part that is open below the controls. */
	protected readonly open = signal<'columns' | null>(null);
	/** The sort by a field, null while a standard sort applies. */
	protected readonly fieldSort = computed(() => {
		const { fields, id } = this.project();
		return shownSort(this.projectView.of(id), fields);
	});

	protected readonly sorts = SORTS.map((value) => ({
		key: `tasks.view.sort.${value}` as const,
		value,
	}));

	protected readonly shows = SHOWS.map((value) => ({
		key: `tasks.view.show.${value}` as const,
		value,
	}));

	public constructor() {
		effect(() => {
			const { fields } = this.project();
			untracked(() => {
				if (fields.length === 0) this.open.set(null);
				this.keepFocus();
			});
		});
	}

	protected chooseMine(box: EventTarget | null): void {
		if (box instanceof HTMLInputElement) this.view.change({ onlyMine: box.checked });
	}

	protected chooseShow(select: EventTarget | null): void {
		if (!(select instanceof HTMLSelectElement)) return;
		const show = SHOWS.find((value) => value === select.value);
		if (show !== undefined) this.view.change({ show });
	}

	/**
	 * A standard sort is one choice for all projects and ends the own one of this project.
	 *
	 * @param select - The control, with a standard sort or the id of a field.
	 */
	protected chooseSort(select: EventTarget | null): void {
		if (!(select instanceof HTMLSelectElement)) return;
		const { value } = select;
		const sort = SORTS.find((standard) => standard === value);
		if (sort === undefined) {
			this.sortByField(value, false);
			return;
		}
		this.view.change({ sort });
		this.projectView.change(this.project().id, { sort: null });
	}

	protected sortByField(field: string, descending: boolean): void {
		this.projectView.change(this.project().id, { sort: { descending, field } });
	}

	protected toggleColumns(): void {
		this.open.update((open) => (open === 'columns' ? null : 'columns'));
	}

	protected closeColumns(event: Event): void {
		if (this.open() !== 'columns') return;
		event.stopPropagation();
		this.open.set(null);
		this.columnsButton()?.nativeElement.focus();
	}

	/**
	 * A load may take the focused control away, as when its field was deleted elsewhere. The focus then
	 * goes from an open part to its button, which has the id of the part and `-button`, and without one
	 * to the sort, which is always there. Call it before the page shows the load.
	 */
	private keepFocus(): void {
		const host = this.host.nativeElement;
		const focused = document.activeElement;
		if (focused === null || !host.contains(focused)) return;
		const part = focused.closest('.task-toolbar__part');
		const next = [focused.id, ...(part === null ? [] : [`${part.id}-button`]), 'task-sort'];
		afterNextRender(
			() => {
				if (document.activeElement !== document.body) return;
				const control = next
					.filter((id) => id !== '')
					.map((id) => host.querySelector<HTMLElement>(`#${id}`))
					.find((element) => element !== null);
				control?.focus();
			},
			{ injector: this.injector },
		);
	}
}
