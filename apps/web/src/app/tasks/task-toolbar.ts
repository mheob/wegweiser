/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { TPipe } from '#/i18n/t-pipe';
import { SHOWS, SORTS, ViewSettings } from '#/tasks/view-settings';

/** Order and filter of the tasks, for the list and the board. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [TPipe],
	selector: 'app-task-toolbar',
	styleUrl: './task-toolbar.css',
	templateUrl: './task-toolbar.html',
})
export class TaskToolbarComponent {
	protected readonly view = inject(ViewSettings);

	protected readonly sorts = SORTS.map((value) => ({
		key: `tasks.view.sort.${value}` as const,
		value,
	}));

	protected readonly shows = SHOWS.map((value) => ({
		key: `tasks.view.show.${value}` as const,
		value,
	}));

	protected chooseMine(box: EventTarget | null): void {
		if (box instanceof HTMLInputElement) this.view.change({ onlyMine: box.checked });
	}

	protected choose(setting: 'show' | 'sort', select: EventTarget | null): void {
		if (!(select instanceof HTMLSelectElement)) return;
		if (setting === 'sort') {
			const sort = SORTS.find((value) => value === select.value);
			if (sort !== undefined) this.view.change({ sort });
		} else {
			const show = SHOWS.find((value) => value === select.value);
			if (show !== undefined) this.view.change({ show });
		}
	}
}
