/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM and shared types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	ElementRef,
	inject,
	input,
	output,
	untracked,
} from '@angular/core';
import type { ProjectDetail, Translator } from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { filterText } from '#/projects/filter-text';
import { ShownTasks } from '#/projects/shown-tasks';
import { TradesSource } from '#/providers/trades-source';
import { FieldFilters } from '#/tasks/field-filters';
import { focusHelp } from '#/ui/focus-help';
import { IconComponent } from '#/ui/icon';

/** What the ids of the entries start with; the field follows. */
const ENTRY = 'task-filter-entry-';

/**
 * The filters by field that hide tasks of a project, above its list and board: what each asks for, a
 * way to change and to remove it, and how many tasks are left. Nothing shows without a filter.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, TPipe],
	selector: 'app-active-filters',
	styleUrl: './active-filters.css',
	templateUrl: './active-filters.html',
})
export class ActiveFiltersComponent {
	public readonly project = input.required<ProjectDetail>();
	/** The person wants to change a filter: the id of its field. */
	public readonly edit = output<string>();
	/** The control with the focus is gone, and no entry here can take it. */
	public readonly unfocused = output();

	private readonly filters = inject(FieldFilters);
	private readonly focus = focusHelp();
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly i18n = inject(I18n);
	private readonly shownTasks = inject(ShownTasks);
	private readonly trades = inject(TradesSource);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);

	protected readonly entries = computed(() => {
		const project = this.project();
		const shown = { locale: this.i18n.locale(), t: this.translator };
		const active = this.filters.active(project);
		return [...active].flatMap(([id, filter]) =>
			project.fields
				.filter((field) => field.id === id)
				.map((field) => ({
					byTrade: filter.kind === 'trade',
					id,
					text: filterText(field, filter, project, shown),
				})),
		);
	});
	protected readonly count = computed(() => this.shownTasks.of(this.project()).length);
	private readonly byTrade = computed(() => this.entries().some((entry) => entry.byTrade));
	protected readonly loading = computed(() => this.byTrade() && this.trades.loading());
	protected readonly failed = computed(() => this.byTrade() && this.trades.failed());

	public constructor() {
		effect(() => {
			const project = this.project();
			if (!this.byTrade()) return;
			untracked(() => {
				this.trades.follow(project);
			});
		});
		effect(() => {
			this.entries();
			this.failed();
			untracked(() => {
				this.keepFocus();
			});
		});
	}

	/**
	 * Takes the focus from the form that is gone, wherever the browser put it: Safari gives it to what
	 * is around a clicked button.
	 *
	 * @param fieldId - The field whose entry takes the focus once it is shown.
	 */
	public focusEntry(fieldId: string): void {
		this.focus.afterRender(() => {
			this.focusFirst([ENTRY + fieldId]);
		});
	}

	protected remove(fieldId: string, button: EventTarget | null): void {
		this.hold(button);
		this.filters.set(this.project().id, fieldId, null);
	}

	protected clear(button: EventTarget | null): void {
		this.hold(button);
		this.filters.clear(this.project().id);
	}

	/**
	 * The button goes away with the failure; its focus goes to the filter it is about.
	 *
	 * @param button - The button.
	 */
	protected retry(button: EventTarget | null): void {
		this.hold(button);
		this.trades.load(this.project());
	}

	/**
	 * Safari does not focus a button that is clicked, so the focus would have no place to go on from.
	 *
	 * @param button - The button that was pressed.
	 */
	private hold(button: EventTarget | null): void {
		if (button instanceof HTMLElement) button.focus();
	}

	/**
	 * An entry may go away by its button or by a load, as when its field was deleted elsewhere. Call it
	 * before the page shows the change.
	 */
	private keepFocus(): void {
		const focused = document.activeElement;
		if (focused === null || !this.host.nativeElement.contains(focused)) return;
		const own = focused.closest('li');
		const items = [...this.host.nativeElement.querySelectorAll('li')];
		const later = own === null ? [] : items.slice(items.indexOf(own) + 1);
		const about =
			focused.id === 'task-filter-reload' ? this.entries().filter(({ byTrade }) => byTrade) : [];
		const next = [
			focused.id,
			...later.map((item) => item.querySelector(`[id^="${ENTRY}"]`)?.id ?? ''),
			...about.map(({ id }) => ENTRY + id),
		];
		this.focus.whenLost(() => {
			this.focusFirst(next);
		});
	}

	/** @param ids - What may take the focus: the first that is there does, or else the toolbar. */
	private focusFirst(ids: readonly string[]): void {
		if (!this.focus.first(ids)) this.unfocused.emit();
	}
}
