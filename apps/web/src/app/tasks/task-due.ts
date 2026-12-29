import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { formatDue } from '#/tasks/due-date';
import { StatusChipComponent } from '#/ui/status-chip';

/** The due date of a task, or that it has none, with a chip when it is overdue. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [StatusChipComponent, TPipe],
	selector: 'app-task-due',
	styleUrl: './task-due.css',
	templateUrl: './task-due.html',
})
export class TaskDueComponent {
	public readonly due = input.required<string | null>();
	public readonly overdue = input.required<boolean>();

	private readonly i18n = inject(I18n);

	protected readonly date = computed(() => {
		const due = this.due();
		return due === null ? null : formatDue(due, this.i18n.locale());
	});
}
