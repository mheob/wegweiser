/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { MessageKey, ProviderTask } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { TPipe } from '#/i18n/t-pipe';
import { LoadProblemComponent } from '#/projects/load-problem';
import { isRefusal, loadProblem } from '#/providers/provider-problem-text';
import { ProvidersApi } from '#/providers/providers-api';
import { isOverdue, todayInBerlin } from '#/tasks/due-date';
import { TaskDueComponent } from '#/tasks/task-due';
import { TaskFocus } from '#/tasks/task-focus';
import { originState } from '#/tasks/task-origin';
import { IconComponent } from '#/ui/icon';

/** What takes the focus when no task can. */
const TASKS_TITLE = 'provider-tasks-title';

/** Some of the tasks under a heading of their own. */
interface Group {
	readonly id: 'done' | 'open';
	readonly key: MessageKey;
	readonly rows: readonly { readonly overdue: boolean; readonly task: ProviderTask }[];
}

/**
 * The tasks and sub-tasks that lie with a provider, as far as the person may see them: the open ones,
 * then the done ones, in the order of the server. They load on their own, so a failure here leaves the
 * page around as it is.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		'aria-labelledby': TASKS_TITLE,
		class: 'wg-card wg-card--outlined',
		role: 'region',
	},
	imports: [IconComponent, LoadProblemComponent, RouterLink, TaskDueComponent, TPipe],
	providers: [TaskFocus],
	selector: 'app-provider-tasks',
	styleUrl: './provider-tasks.css',
	templateUrl: './provider-tasks.html',
})
class ProviderTasksComponent {
	/** As in the address of the page. */
	public readonly providerId = input.required<string>();

	private readonly session = inject(SessionStore);
	private readonly resource = inject(ProvidersApi).tasks(this.providerId);

	protected readonly problem = computed(() =>
		loadProblem(
			this.resource.error(),
			this.session.can('providers.manage'),
			'providers.problem.loadTasks',
		),
	);
	protected readonly tasks = computed(() =>
		this.problem() === null && this.resource.hasValue() ? this.resource.value().tasks : null,
	);
	/** The answer that the person may not see the provider, or that it is gone; a new one each time. */
	public readonly refusal = computed(() => {
		const error = this.resource.error();
		return isRefusal(error) ? error : null;
	});
	/** Whether the tasks are there, or could not be loaded. */
	public readonly settled = computed(() => this.tasks() !== null || this.problem() !== null);

	protected readonly groups = computed(() => {
		const today = todayInBerlin(new Date());
		const rows = (this.tasks() ?? []).map((task) => ({
			overdue: task.completedAt === null && isOverdue(task.due, today),
			task,
		}));
		const groups: Group[] = [
			{
				id: 'open',
				key: 'tasks.panel.open',
				rows: rows.filter(({ task }) => task.completedAt === null),
			},
			{
				id: 'done',
				key: 'tasks.mine.done',
				rows: rows.filter(({ task }) => task.completedAt !== null),
			},
		];
		return groups.filter((group) => group.rows.length > 0);
	});
	/** Closing a task that was opened here leads back to the provider. */
	protected readonly linkState = computed(() => originState(`/dienstleister/${this.providerId()}`));

	public constructor() {
		inject(TaskFocus).watch({
			fallback: TASKS_TITLE,
			loaded: this.tasks,
			shown: () => this.groups().flatMap(({ rows }) => rows.map(({ task }) => task.id)),
		});
	}
}

export { ProviderTasksComponent, TASKS_TITLE };
