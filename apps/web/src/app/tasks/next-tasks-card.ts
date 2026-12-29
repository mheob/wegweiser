/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { lastLoaded } from '#/api/last-loaded';
import { SessionStore } from '#/auth/session-store';
import { TPipe } from '#/i18n/t-pipe';
import { LoadProblemComponent } from '#/projects/load-problem';
import { isOverdue, todayInBerlin } from '#/tasks/due-date';
import { MyTasksApi } from '#/tasks/my-tasks-api';
import { TaskDueComponent } from '#/tasks/task-due';
import { TaskFocus } from '#/tasks/task-focus';
import { TaskNameComponent } from '#/tasks/task-name';
import { TaskReturn } from '#/tasks/task-origin';
import { IconComponent } from '#/ui/icon';

/** How many tasks the card shows. */
const SHOWN = 5;

/** What takes the focus when no task can. */
const TITLE = 'next-tasks-title';

/** The start page card with the first open tasks of "my tasks", in the same order. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'wg-card wg-card--outlined' },
	imports: [
		IconComponent,
		LoadProblemComponent,
		RouterLink,
		TaskDueComponent,
		TaskNameComponent,
		TPipe,
	],
	providers: [TaskFocus],
	selector: 'app-next-tasks-card',
	styleUrl: './next-tasks-card.css',
	templateUrl: './next-tasks-card.html',
})
export class NextTasksCardComponent {
	private readonly resource = inject(MyTasksApi).tasks();
	private readonly session = inject(SessionStore);

	protected readonly loaded = lastLoaded(this.resource, () => this.session.me()?.id ?? '');
	protected readonly failed = computed(() => this.resource.error() !== undefined);
	protected readonly rows = computed(() => {
		const today = todayInBerlin(new Date());
		return (this.loaded()?.tasks ?? [])
			.slice(0, SHOWN)
			.map((task) => ({ overdue: isOverdue(task.due, today), task }));
	});

	public constructor() {
		inject(TaskFocus).watch({
			fallback: TITLE,
			loaded: this.loaded,
			shown: () => this.rows().map(({ task }) => task.id),
		});
		inject(TaskReturn).arrive('/', () => this.loaded() !== undefined || this.failed(), TITLE);
	}
}
