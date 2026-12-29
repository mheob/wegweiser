/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { computed, Directive, effect, inject, input, untracked } from '@angular/core';
import type {
	MessageKey,
	MoveTaskRequest,
	ProjectDetail,
	Section,
	TaskSummary,
} from '@wegweiser/shared';
import { formatBerlinDate, hasLevel, intlTag, roleLabelKey } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import type { TaskDrop } from '#/tasks/drag-move';
import { isOverdue, todayInBerlin } from '#/tasks/due-date';
import { TaskActions } from '#/tasks/task-actions';
import { TaskFocus } from '#/tasks/task-focus';
import type { MoveTargets } from '#/tasks/task-move-menu';
import type { TaskPerson } from '#/tasks/task-people';
import { indexAfterMove, isMine, moveForDrop, sortTasks } from '#/tasks/task-view';
import { ViewSettings } from '#/tasks/view-settings';

/** One task as the list and the board show it. */
interface Row {
	readonly task: TaskSummary;
	readonly done: boolean;
	/** A tick is on its way. */
	readonly busy: boolean;
	readonly overdue: boolean;
	readonly due: string | null;
	readonly priority: MessageKey;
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

const isDone = (task: TaskSummary): boolean => task.completedAt !== null;

/**
 * What the list and the board of a project have in common: the tasks of each section in the order
 * and filter of the person, and ticking, moving and dropping them. A task shows what the person did
 * until a load shows it too, and it stays in the view until the server agreed. The view provides
 * `TaskFocus`; `TaskActions` comes from the page.
 */
@Directive()
abstract class SectionViewDirective {
	public readonly project = input.required<ProjectDetail>();

	private readonly actions = inject(TaskActions);
	private readonly focus = inject(TaskFocus);
	private readonly i18n = inject(I18n);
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
		effect(() => {
			this.project();
			untracked(() => {
				this.focus.keep();
			});
		});
	}

	protected async tick(task: TaskSummary, box: EventTarget | null): Promise<void> {
		if (!(box instanceof HTMLInputElement)) return;
		const pending = this.actions.ticks().get(task.id);
		// The first click is still on its way: the box keeps showing it.
		if (pending !== undefined && !pending.sent) {
			box.checked = pending.done;
			return;
		}
		const done = box.checked;
		if (await this.actions.tick(task, done)) this.settleTick(task, done);
		else box.checked = !done;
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

	/**
	 * The server agreed to a tick: the task may leave the view, and the focus goes on then.
	 *
	 * @param task - The task.
	 * @param done - Whether it was ticked off or reopened.
	 */
	private settleTick(task: TaskSummary, done: boolean): void {
		const { show } = this.view.current();
		// The page does not show the tick yet, so the task is still there.
		if (show !== 'all' && done !== (show === 'done')) this.focus.leave(task.id, task.sectionId);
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
		const tick = this.actions.ticks().get(task.id);
		// A task stays where it is until the server agreed.
		const done = tick === undefined ? isDone(task) : tick.sent === tick.done;
		return done === (show === 'done');
	}

	private row(task: TaskSummary, today: string, move: MoveTargets): Row {
		const tick = this.actions.ticks().get(task.id);
		const done = tick?.done ?? isDone(task);
		const locale = this.i18n.locale();
		const targets = move.up !== null || move.down !== null || move.sections.length > 0;
		return {
			busy: tick !== undefined && !tick.sent,
			done,
			due: task.due === null ? null : formatBerlinDate(new Date(`${task.due}T12:00:00Z`), locale),
			movable: this.canWrite() && targets,
			move,
			overdue: !done && isOverdue(task.due, today),
			priority: `tasks.priority.${task.priority}` as const,
			responsible: this.people(task),
			task,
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
