/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { computed, Directive, inject, input } from '@angular/core';
import type {
	ListedTask,
	ListField,
	MoveTaskRequest,
	ProjectDetail,
	Section,
	SubtaskValues,
	TaskSummary,
	Translator,
} from '@wegweiser/shared';
import { hasLevel, intlTag, roleLabelKey } from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { ShownTasks } from '#/projects/shown-tasks';
import type { TaskDrop } from '#/tasks/drag-move';
import { todayInBerlin } from '#/tasks/due-date';
import { fieldOf, shownValue, type ShownValue } from '#/tasks/field-display';
import { sortByField } from '#/tasks/field-sort';
import { ProjectViewSettings, shownColumns, shownSort } from '#/tasks/project-view-settings';
import { TaskActions } from '#/tasks/task-actions';
import { TaskFocus } from '#/tasks/task-focus';
import type { MoveTargets } from '#/tasks/task-move-menu';
import type { TaskPerson } from '#/tasks/task-people';
import { type TaskRow, TaskRows } from '#/tasks/task-rows';
import { indexAfterMove, moveForDrop, sortTasks } from '#/tasks/task-view';
import { ViewSettings } from '#/tasks/view-settings';

/** One task as the list and the board show it. */
interface Row extends TaskRow {
	/** Its sub-tasks that match the filters in its place. */
	readonly found: readonly SubtaskValues[];
	readonly responsible: readonly TaskPerson[];
	readonly move: MoveTargets;
	/** Whether the person may move it and there is somewhere to go. */
	readonly movable: boolean;
	/** Its own values, one for each column. */
	readonly values: readonly { readonly field: ListField; readonly shown: ShownValue }[];
}

/** One section with the tasks that are shown. */
interface SectionRows {
	readonly id: string;
	readonly name: string;
	/** It has no tasks at all, not even hidden ones. */
	readonly empty: boolean;
	readonly rows: readonly Row[];
}

const sectionTasks = (project: ProjectDetail, sectionId: string): ListedTask[] =>
	project.tasks.filter((task) => task.sectionId === sectionId);

/**
 * What the list and the board of a project have in common: the tasks of each section in the order
 * and filter of the person, and ticking, moving and dropping them. The view provides `TaskFocus`;
 * `ShownTasks`, `TaskRows` and `TaskActions` come from the page.
 */
@Directive()
abstract class SectionViewDirective {
	public readonly project = input.required<ProjectDetail>();

	private readonly actions = inject(TaskActions);
	private readonly focus = inject(TaskFocus);
	private readonly i18n = inject(I18n);
	private readonly projectView = inject(ProjectViewSettings);
	private readonly rows = inject(TaskRows);
	private readonly shownTasks = inject(ShownTasks);
	private readonly view = inject(ViewSettings);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);

	/** What matches the filters in place of each task that is shown, by its id. */
	private readonly found = computed(
		() => new Map(this.shownTasks.of(this.project()).map(({ found, task }) => [task.id, found])),
	);
	/** The sort by a field, null while a standard sort applies. */
	private readonly fieldSort = computed(() => {
		const { fields, id } = this.project();
		return shownSort(this.projectView.of(id), fields);
	});
	/** The fields that are columns. */
	protected readonly columns = computed<readonly ListField[]>(() => {
		const { fields, id } = this.project();
		return shownColumns(this.projectView.of(id), fields);
	});
	/** What the tasks are sorted by: a standard sort or the id of a field. */
	protected readonly order = computed(() => {
		const own = this.fieldSort();
		if (own !== null) return { by: own.field.id, descending: own.descending };
		const by = this.view.current().sort;
		// The high priority comes first.
		return { by, descending: by === 'priority' };
	});
	protected readonly moving = computed(() => this.actions.moving() !== null);
	protected readonly manual = computed(() => this.order().by === 'manual');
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
		const shown = this.sorted(all.filter((task) => this.found().has(task.id)));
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

	private sorted(tasks: readonly ListedTask[]): ListedTask[] {
		const own = this.fieldSort();
		return own === null
			? sortTasks(tasks, this.view.current().sort, intlTag(this.i18n.locale()))
			: sortByField(tasks, own.field, own.descending, {
					locale: this.i18n.locale(),
					t: this.translator,
				});
	}

	private row(task: ListedTask, today: string, move: MoveTargets): Row {
		const targets = move.up !== null || move.down !== null || move.sections.length > 0;
		return {
			...this.rows.row(task, today),
			found: this.found().get(task.id) ?? [],
			movable: this.canWrite() && targets,
			move,
			responsible: this.people(task),
			values: this.columns().map((field) => ({
				field,
				shown: shownValue(fieldOf(field, task.values), this.translator, this.i18n.locale()),
			})),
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
