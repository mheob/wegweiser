/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	untracked,
} from '@angular/core';
import { hasLevel, type MyTask } from '@wegweiser/shared';

import { lastLoaded } from '#/api/last-loaded';
import { SessionStore } from '#/auth/session-store';
import { TPipe } from '#/i18n/t-pipe';
import { LoadProblemComponent } from '#/projects/load-problem';
import { isOverdue, todayInBerlin } from '#/tasks/due-date';
import { LostSavesComponent } from '#/tasks/lost-saves-list';
import { MyTasksApi } from '#/tasks/my-tasks-api';
import { TaskActions } from '#/tasks/task-actions';
import { TaskDueComponent } from '#/tasks/task-due';
import { TaskFocus } from '#/tasks/task-focus';
import { TaskMessagesComponent } from '#/tasks/task-messages';
import { TaskNameComponent } from '#/tasks/task-name';
import { TaskReturn } from '#/tasks/task-origin';
import { TaskPriorityComponent } from '#/tasks/task-priority';
import { TaskRows } from '#/tasks/task-rows';
import { ViewSettings } from '#/tasks/view-settings';

/** The groups in the order of the page. */
const GROUPS = ['overdue', 'upcoming', 'undated', 'done'] as const;
type Group = (typeof GROUPS)[number];

/** What takes the focus when no task can. */
const TITLE = 'my-tasks-title';

/**
 * All open tasks and sub-tasks the person is responsible for, across projects, by date. Filters add
 * those they are involved in and the done ones. Whoever may write in a project ticks its tasks off
 * here; a task keeps its place until the server agreed.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		LoadProblemComponent,
		LostSavesComponent,
		TaskDueComponent,
		TaskMessagesComponent,
		TaskNameComponent,
		TaskPriorityComponent,
		TPipe,
	],
	providers: [TaskActions, TaskFocus, TaskRows],
	selector: 'app-my-tasks-page',
	styleUrl: './my-tasks-page.css',
	templateUrl: './my-tasks-page.html',
})
export class MyTasksPage {
	private readonly actions = inject(TaskActions);
	protected readonly rows = inject(TaskRows);
	private readonly session = inject(SessionStore);
	protected readonly view = inject(ViewSettings);

	/** What is shown belongs to the account. */
	private readonly account = computed(() => this.session.me()?.id ?? '');
	private readonly resource = inject(MyTasksApi).tasks(() => {
		const { mineDone, mineInvolved } = this.view.current();
		return { done: mineDone, involved: mineInvolved };
	});
	protected readonly loaded = lastLoaded(this.resource, this.account);
	/** The list shown belongs to the filter: while another one loads, or failed to, the last one stays. */
	protected readonly current = computed(() => this.resource.hasValue());
	protected readonly failed = computed(() => this.resource.error() !== undefined);

	protected readonly groups = computed(() => {
		const today = todayInBerlin(new Date());
		const tasks = this.loaded()?.tasks ?? [];
		const shown = GROUPS.filter((id) => id !== 'done' || this.view.current().mineDone);
		return shown
			.map((id) => ({
				id,
				key: `tasks.mine.${id}` as const,
				rows: tasks
					.filter((task) => this.groupOf(task, today) === id)
					.map((task) => this.rows.row(task, today)),
			}))
			.filter(({ rows }) => rows.length > 0);
	});

	public constructor() {
		effect(() => {
			this.account();
			untracked(() => {
				this.actions.reset();
			});
		});
		effect(() => {
			const loaded = this.loaded();
			if (loaded !== undefined) this.actions.see(loaded.tasks);
		});
		inject(TaskFocus).watch({
			fallback: TITLE,
			loaded: this.loaded,
			shown: () => this.groups().flatMap(({ rows }) => rows.map(({ task }) => task.id)),
		});
		inject(TaskReturn).arrive(
			'/meine-aufgaben',
			() => this.loaded() !== undefined || this.failed(),
			TITLE,
		);
	}

	protected canWrite(task: MyTask): boolean {
		return hasLevel(task.level, 'write');
	}

	protected filter(setting: 'mineDone' | 'mineInvolved', box: EventTarget | null): void {
		if (box instanceof HTMLInputElement) this.view.change({ [setting]: box.checked });
	}

	private groupOf(task: MyTask, today: string): Group {
		if (this.rows.isDone(task)) return 'done';
		if (task.due === null) return 'undated';
		return isOverdue(task.due, today) ? 'overdue' : 'upcoming';
	}
}
