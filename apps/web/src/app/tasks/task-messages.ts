import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { TPipe } from '#/i18n/t-pipe';
import { TaskActions } from '#/tasks/task-actions';

/** What became of the changes of a page: the last one that worked, and every refusal. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [ProblemAlertComponent, TPipe],
	selector: 'app-task-messages',
	styleUrl: './task-messages.css',
	templateUrl: './task-messages.html',
})
export class TaskMessagesComponent {
	private readonly actions = inject(TaskActions);

	protected readonly notice = this.actions.notice;
	protected readonly problems = this.actions.problems;
}
