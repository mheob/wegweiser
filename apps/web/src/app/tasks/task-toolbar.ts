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
	output,
	signal,
	untracked,
} from '@angular/core';
import type { ProjectDetail } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { TPipe } from '#/i18n/t-pipe';
import { ColumnChooserComponent } from '#/projects/column-chooser';
import { FilterFormComponent } from '#/projects/filter-form';
import { ProjectViewSettings, shownSort } from '#/tasks/project-view-settings';
import { SHOWS, SORTS, ViewSettings } from '#/tasks/view-settings';
import { IconComponent } from '#/ui/icon';

/** The parts that open below the controls, one at a time. */
const PARTS = ['filter', 'columns'] as const;
type Part = (typeof PARTS)[number];

/** Order, filter and columns of the tasks of a project, for the list and the board. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [ColumnChooserComponent, FilterFormComponent, IconComponent, TPipe],
	selector: 'app-task-toolbar',
	styleUrl: './task-toolbar.css',
	templateUrl: './task-toolbar.html',
})
export class TaskToolbarComponent {
	public readonly project = input.required<ProjectDetail>();
	/** A filter was set and the form is closed: the id of its field. */
	public readonly filtered = output<string>();

	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly injector = inject(Injector);
	private readonly projectView = inject(ProjectViewSettings);
	private readonly session = inject(SessionStore);
	protected readonly view = inject(ViewSettings);

	protected readonly open = signal<Part | null>(null);
	/** The field chosen in the form of the filter. */
	protected readonly filterField = signal<string | null>(null);
	/** The sort by a field, null while a standard sort applies. */
	protected readonly fieldSort = computed(() => {
		const { fields, id } = this.project();
		return shownSort(this.projectView.of(id), fields);
	});

	protected readonly parts = PARTS;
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
			// Without it, the form loses the choice of trades.
			this.session.can('providers.manage');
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

	/** @param fieldId - The field whose filter the person wants to change. */
	public openFilter(fieldId: string): void {
		this.filterField.set(fieldId);
		this.open.set('filter');
		this.focusAfterRender('task-filter-field');
	}

	/** Takes the focus from a filter that is gone. */
	public focusFilter(): void {
		this.focusFirst(['task-filter-button', 'task-sort']);
	}

	protected toggle(part: Part): void {
		this.filterField.set(null);
		this.open.update((open) => (open === part ? null : part));
	}

	protected close(part: Part, event: Event): void {
		if (this.open() !== part) return;
		event.stopPropagation();
		this.open.set(null);
		this.focusFirst([`task-${part}-button`]);
	}

	protected finishFilter(fieldId: string): void {
		this.open.set(null);
		this.filtered.emit(fieldId);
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
				if (document.activeElement === document.body) this.focusFirst(next);
			},
			{ injector: this.injector },
		);
	}

	private focusAfterRender(id: string): void {
		afterNextRender(
			() => {
				this.focusFirst([id]);
			},
			{ injector: this.injector },
		);
	}

	/** @param ids - What may take the focus: the first that is there does. */
	private focusFirst(ids: readonly string[]): void {
		const control = ids
			.filter((id) => id !== '')
			.map((id) => this.host.nativeElement.querySelector<HTMLElement>(`#${id}`))
			.find((element) => element !== null);
		control?.focus();
	}
}
