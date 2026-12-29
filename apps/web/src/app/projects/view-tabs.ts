/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	type ElementRef,
	inject,
	input,
	viewChildren,
} from '@angular/core';

import { TPipe } from '#/i18n/t-pipe';
import { type TaskView, VIEWS, ViewSettings } from '#/tasks/view-settings';

/** The index of the last entry, for `at`; it also is what comes before the first one. */
const LAST = -1;

/**
 * List or board, as tabs: the arrow keys, Home and End go to a tab and show its view. The choice is
 * kept for the person. The panel is `panelId`, named by the tab `view-tab-` and the view.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [TPipe],
	selector: 'app-view-tabs',
	styleUrl: './view-tabs.css',
	templateUrl: './view-tabs.html',
})
export class ViewTabsComponent {
	public readonly panelId = input.required<string>();

	protected readonly settings = inject(ViewSettings);
	private readonly buttons = viewChildren<ElementRef<HTMLElement>>('tab');
	protected readonly tabs = VIEWS.map((value) => ({
		key: `tasks.view.${value}` as const,
		value,
	}));

	protected choose(view: TaskView): void {
		this.settings.change({ view });
	}

	protected step(event: KeyboardEvent, from: number): void {
		// With a modifier the keys belong to the browser, such as Alt and the left arrow for "back".
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		const to = new Map([
			['ArrowLeft', from - 1],
			['ArrowRight', (from + 1) % VIEWS.length],
			['End', LAST],
			['Home', 0],
		]).get(event.key);
		const view = to === undefined ? undefined : VIEWS.at(to);
		if (to === undefined || view === undefined) return;
		event.preventDefault();
		this.choose(view);
		this.buttons().at(to)?.nativeElement.focus();
	}
}
