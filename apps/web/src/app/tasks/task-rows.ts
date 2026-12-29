/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { inject, Injectable } from '@angular/core';
import type { TaskSummary } from '@wegweiser/shared';

import { isOverdue } from '#/tasks/due-date';
import { TaskActions } from '#/tasks/task-actions';

/** One task as a view shows it. */
interface TaskRow<T extends TaskSummary = TaskSummary> {
	readonly task: T;
	/** Whether its box is ticked. */
	readonly done: boolean;
	/** A tick is on its way. */
	readonly busy: boolean;
	readonly overdue: boolean;
}

/**
 * The tasks of one view with the ticks of the person. A box shows what the person did until a load
 * shows it too; the task keeps its place until the server agreed. Provide it in the component that
 * shows the tasks; `TaskActions` comes from the page.
 */
@Injectable()
class TaskRows {
	private readonly actions = inject(TaskActions);

	/**
	 * @param task - A loaded task.
	 * @param today - Today as `YYYY-MM-DD`.
	 * @returns How it is shown.
	 */
	public row<T extends TaskSummary>(task: T, today: string): TaskRow<T> {
		const tick = this.actions.ticks().get(task.id);
		const done = tick?.done ?? task.completedAt !== null;
		return {
			busy: tick !== undefined && !tick.sent,
			done,
			overdue: !done && isOverdue(task.due, today),
			task,
		};
	}

	/**
	 * @param task - A loaded task.
	 * @returns Whether it belongs to the done ones. A tick counts once the server agreed.
	 */
	public isDone(task: TaskSummary): boolean {
		const tick = this.actions.ticks().get(task.id);
		return tick === undefined ? task.completedAt !== null : tick.sent === tick.done;
	}

	public async tick(task: TaskSummary, box: EventTarget | null): Promise<void> {
		if (!(box instanceof HTMLInputElement)) return;
		const pending = this.actions.ticks().get(task.id);
		// The first click is still on its way: the box keeps showing it.
		if (pending !== undefined && !pending.sent) {
			box.checked = pending.done;
			return;
		}
		const done = box.checked;
		if (!(await this.actions.tick(task, done))) box.checked = !done;
	}
}

export type { TaskRow };
export { TaskRows };
