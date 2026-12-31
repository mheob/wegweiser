/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	effect,
	inject,
	input,
	signal,
	untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CreateTaskRequest, TaskDetail, TaskSummary, Translator } from '@wegweiser/shared';
import { createTaskSchema } from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { ProjectsApi } from '#/projects/projects-api';
import { projectsProblemText } from '#/projects/projects-problem-text';
import { formatDue } from '#/tasks/due-date';
import { FieldDraft } from '#/tasks/field-draft';
import { TaskRouteState } from '#/tasks/task-route-state';
import { TaskSaves } from '#/tasks/task-saves';
import { TasksApi } from '#/tasks/tasks-api';
import { IconComponent } from '#/ui/icon';

/** A sub-task as the block shows it. */
interface SubtaskRow {
	readonly task: TaskSummary;
	readonly done: boolean;
	readonly due: string | null;
}

/**
 * The sub-tasks of a task, with ticking and adding. It needs the `TaskSaves` of the panel around it and the `TaskRouteState` of
 * the page.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, ProblemAlertComponent, RouterLink, TPipe],
	selector: 'app-task-subtasks',
	styleUrl: './task-subtasks.css',
	templateUrl: './task-subtasks.html',
})
export class TaskSubtasksComponent {
	public readonly task = input.required<TaskDetail>();
	public readonly editable = input.required<boolean>();
	/** The level of the heading, where it is not the one of its tag. */
	public readonly headingLevel = input<number | null>(null);

	private readonly api = inject(TasksApi);
	private readonly i18n = inject(I18n);
	private readonly projects = inject(ProjectsApi);
	private readonly saves = inject(TaskSaves);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);
	protected readonly state = inject(TaskRouteState);
	private destroyed = false;

	private readonly ticks = new Map<string, FieldDraft<boolean>>();
	/** Changes with every new tick field, so the rows are computed again. */
	private readonly ticked = signal(0);

	protected readonly problem = signal<string | null>(null);
	protected readonly invalid = signal(false);

	protected readonly rows = computed<SubtaskRow[]>(() => {
		this.ticked();
		return this.task().children.map((task) => ({
			done: this.ticks.get(task.id)?.shown(task.completedAt !== null) ?? task.completedAt !== null,
			due: task.due === null ? null : formatDue(task.due, this.i18n.locale()),
			task,
		}));
	});

	public constructor() {
		effect(() => {
			const { children } = this.task();
			untracked(() => {
				for (const child of children) {
					this.ticks.get(child.id)?.loaded(child.completedAt !== null);
				}
			});
		});
		inject(DestroyRef).onDestroy(() => {
			this.destroyed = true;
		});
	}

	protected tick(task: TaskSummary, box: EventTarget | null): void {
		if (!(box instanceof HTMLInputElement)) return;
		let field = this.ticks.get(task.id);
		if (field === undefined) {
			field = new FieldDraft<boolean>((first, second) => first === second, {
				keepsRefused: false,
			});
			this.ticks.set(task.id, field);
			this.ticked.update((count) => count + 1);
		}
		this.problem.set(null);
		field.edit(box.checked);
		const sent = field.take(task.completedAt !== null);
		if (sent !== null) this.send(task, field, sent, box);
	}

	// oxlint-disable-next-line max-params -- the task, its field, what goes and where it was ticked
	private send(
		{ id, name }: TaskSummary,
		field: FieldDraft<boolean>,
		sent: NonNullable<ReturnType<FieldDraft<boolean>['take']>>,
		box: HTMLInputElement,
	): void {
		this.saves.queue(async () => {
			const result = await (sent.value ? this.api.complete(id) : this.api.reopen(id));
			if (result.ok) {
				field.succeeded(sent);
				return;
			}
			box.checked = !sent.value;
			field.refused(sent, result.error);
			// What is shown is out of date, or the rights changed.
			this.projects.reload();
			if (this.destroyed) {
				this.saves.report({
					code: result.error,
					field: this.i18n.translate('tasks.panel.done'),
					name,
					text: '',
				});
			}
			this.problem.set(
				this.i18n.translate('tasks.list.refused', {
					name,
					reason: projectsProblemText(result.error, this.translator),
				}),
			);
		});
	}

	/**
	 * An emptied field gives a refused name up: it is not kept for later.
	 *
	 * @param value - What is in the field.
	 */
	protected typeName(value: string): void {
		if (value.trim() === '') this.saves.refusedSubtask = null;
	}

	protected add(event: Event, field: HTMLInputElement): void {
		event.preventDefault();
		const { id: parentId, projectId } = this.task();
		const parsed = createTaskSchema.safeParse({ name: field.value, parentId });
		this.invalid.set(!parsed.success);
		if (!parsed.success) {
			field.focus();
			return;
		}
		this.create(projectId, parsed.data, field);
	}

	/**
	 * Empties the field for the next name and sends this one; a refusal gives the name back.
	 *
	 * @param projectId - The project.
	 * @param request - The new sub-task.
	 * @param field - Where the name was typed.
	 */
	private create(projectId: string, request: CreateTaskRequest, field: HTMLInputElement): void {
		const typed = field.value;
		field.value = '';
		this.problem.set(null);
		this.saves.refusedSubtask = null;
		this.saves.queue(async () => {
			const result = await this.api.create(projectId, request);
			if (result.ok) return;
			if (field.value === '') field.value = typed;
			this.saves.refusedSubtask = { code: result.error, name: typed };
			this.projects.reload();
			this.problem.set(projectsProblemText(result.error, this.translator));
			if (this.destroyed) {
				this.saves.report({
					code: result.error,
					field: this.i18n.translate('tasks.panel.name'),
					name: typed,
					text: typed,
				});
			}
		});
	}
}
