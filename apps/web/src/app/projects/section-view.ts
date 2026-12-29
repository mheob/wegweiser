/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { computed, Directive, inject, input } from '@angular/core';
import type { MoveTaskRequest, ProjectDetail, Section, TaskSummary } from '@wegweiser/shared';
import { hasLevel, intlTag, roleLabelKey } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import type { TaskDrop } from '#/tasks/drag-move';
import { todayInBerlin } from '#/tasks/due-date';
import { TaskActions } from '#/tasks/task-actions';
import { TaskFocus } from '#/tasks/task-focus';
import type { MoveTargets } from '#/tasks/task-move-menu';
import type { TaskPerson } from '#/tasks/task-people';
import { type TaskRow, TaskRows } from '#/tasks/task-rows';
import { indexAfterMove, isMine, moveForDrop, sortTasks } from '#/tasks/task-view';
import { ViewSettings } from '#/tasks/view-settings';

/** One task as the list and the board show it. */
interface Row extends TaskRow {
	readonly responsible: readonly TaskPerson[];
	readonly move: MoveTargets;
	/** Whether the person may move it and there is somewhere to go. */
	readonly movable: boolean;
}

/** One section with the tasks that are shown. */
interface SectionRows {
	readonly id: string;
	readonly name: string;
	/** It has no tasks at all, not even hidden ones. */
	readonly empty: boolean;
	readonly rows: readonly Row[];
}

const sectionTasks = (project: ProjectDetail, sectionId: string): TaskSummary[] =>
	project.tasks.filter((task) => task.sectionId === sectionId);

/**
 * What the list and the board of a project have in common: the tasks of each section in the order
 * and filter of the person, and ticking, moving and dropping them. The view provides `TaskFocus` and
 * `TaskRows`; `TaskActions` comes from the page.
 */
@Directive()
abstract class SectionViewDirective {
	public readonly project = input.required<ProjectDetail>();

	private readonly actions = inject(TaskActions);
	private readonly focus = inject(TaskFocus);
	private readonly i18n = inject(I18n);
	private readonly rows = inject(TaskRows);
	private readonly session = inject(SessionStore);
	private readonly view = inject(ViewSettings);

	protected readonly moving = computed(() => this.actions.moving() !== null);
	protected readonly manual = computed(() => this.view.current().sort === 'manual');
	protected readonly canWrite = computed(
		() => !this.project().archived && hasLevel(this.project().level, 'write'),
	);
	protected readonly sections = computed<SectionRows[]>(() => {
		const project = this.project();
		const today = todayInBerlin(new Date());
		return project.sections.map((section) => this.section(project, section, today));
	});

	public constructor() {
		this.focus.watch({
			loaded: this.project,
			shown: () => this.sections().flatMap(({ rows }) => rows.map(({ task }) => task.id)),
		});
	}

	protected async tick(task: TaskSummary, box: EventTarget | null): Promise<void> {
		return this.rows.tick(task, box);
	}

	/**
	 * Moves a task by its menu. The focus is on the button of the menu; should it get lost on the way,
	 * it goes back there, unless the refusal took it.
	 *
	 * @param task - The task.
	 * @param to - Its new place.
	 */
	protected async move(task: TaskSummary, to: MoveTaskRequest): Promise<void> {
		if ((await this.actions.move(task, to)) === 'moved') this.focus.recover(`task-move-${task.id}`);
	}

	/**
	 * A dropped task keeps the focus where it is. One that is gone is still sent: the refusal says so
	 * and loads again.
	 *
	 * @param drop - What was dropped where.
	 * @param drop.task - The task.
	 * @param drop.before - The task it was dropped before.
	 * @param sectionId - The section it was dropped on.
	 */
	protected async drop({ before, task }: TaskDrop, sectionId: string): Promise<void> {
		const to = moveForDrop({
			all: sectionTasks(this.project(), sectionId).map(({ id }) => id),
			before,
			id: task.id,
			manual: this.manual(),
			sectionId,
		});
		if (to !== null) await this.actions.move(task, to);
	}

	private section(project: ProjectDetail, { id, name }: Section, today: string): SectionRows {
		const all = sectionTasks(project, id);
		const shown = sortTasks(
			all.filter((task) => this.isShown(task)),
			this.view.current().sort,
			intlTag(this.i18n.locale()),
		);
		const ids = { all: all.map((task) => task.id), visible: shown.map((task) => task.id) };
		const others = project.sections
			.filter((other) => other.id !== id)
			.map((other) => ({
				end: sectionTasks(project, other.id).length,
				id: other.id,
				name: other.name,
			}));
		const step = (taskId: string, direction: 'down' | 'up'): number | null =>
			this.manual() ? indexAfterMove({ ...ids, direction, id: taskId }) : null;
		return {
			empty: all.length === 0,
			id,
			name,
			rows: shown.map((task) =>
				this.row(task, today, {
					down: step(task.id, 'down'),
					sections: others,
					up: step(task.id, 'up'),
				}),
			),
		};
	}

	private isShown(task: TaskSummary): boolean {
		const { onlyMine, show } = this.view.current();
		const me = this.session.me();
		if (onlyMine && (me === null || !isMine(task, me))) return false;
		if (show === 'all') return true;
		return this.rows.isDone(task) === (show === 'done');
	}

	private row(task: TaskSummary, today: string, move: MoveTargets): Row {
		const targets = move.up !== null || move.down !== null || move.sections.length > 0;
		return {
			...this.rows.row(task, today),
			movable: this.canWrite() && targets,
			move,
			responsible: this.people(task),
		};
	}

	private people({ responsible }: TaskSummary): TaskPerson[] {
		return responsible.map((entry) =>
			entry.kind === 'role'
				? { active: true, id: entry.role, name: this.i18n.translate(roleLabelKey(entry.role)) }
				: {
						active: entry.person.active,
						id: entry.person.id,
						name: entry.person.name ?? this.i18n.translate('audit.deletedPerson'),
					},
		);
	}
}

export type { Row, SectionRows };
export { SectionViewDirective };
