import {
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	effect,
	inject,
	input,
} from '@angular/core';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { projectsProblemText } from '#/projects/projects-problem-text';
import { LostSaves } from '#/tasks/lost-saves';

/** Shows the person what was not saved. Once shown, it is gone with the page. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [ProblemAlertComponent, TPipe],
	selector: 'app-lost-saves',
	styleUrl: './lost-saves-list.css',
	templateUrl: './lost-saves-list.html',
})
export class LostSavesComponent {
	/** Whether the names of the tasks stay out, because the person has no access any more. */
	public readonly unnamed = input(false);

	private readonly i18n = inject(I18n);
	private readonly saves = inject(LostSaves);

	protected readonly entries = computed(() =>
		this.saves.own().map((entry) => {
			// Without access, or without the task, only the person's own text is shown, not its name.
			const isGone = entry.code === 'not_found' && entry.taskVisible !== true;
			const unnamed = this.unnamed() || isGone;
			const { field } = entry;
			const reason =
				entry.reason === undefined
					? projectsProblemText(entry.code, (key, values) => this.i18n.translate(key, values))
					: this.i18n.translate(entry.reason);
			if (entry.unclear === true) {
				const name = unnamed ? field : entry.name;
				return {
					text: this.i18n.translate('tasks.list.refused', { name, reason }),
					typed: entry.text,
				};
			}
			const params = { field, name: entry.name, reason };
			return {
				text: this.i18n.translate(unnamed ? 'tasks.panel.unsaved' : 'tasks.panel.lost', params),
				typed: entry.text,
			};
		}),
	);

	public constructor() {
		effect(() => {
			this.saves.see(this.saves.own());
		});
		// Not what a panel reports as it goes away together with this page: the next one shows that.
		inject(DestroyRef).onDestroy(() => {
			this.saves.removeSeen();
		});
	}
}
