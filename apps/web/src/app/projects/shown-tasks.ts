/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { computed, inject, Injectable } from '@angular/core';
import {
	intlTag,
	type ListedTask,
	type ProjectDetail,
	type SubtaskValues,
} from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { TradesSource } from '#/providers/trades-source';
import { matchOf } from '#/tasks/field-filter';
import { FieldFilters } from '#/tasks/field-filters';
import { TaskRows } from '#/tasks/task-rows';
import { isMine } from '#/tasks/task-view';
import { ViewSettings } from '#/tasks/view-settings';

/** A task that is shown, and why. */
interface ShownTask {
	/** The sub-tasks that match the filters in its place. */
	readonly found: readonly SubtaskValues[];
	readonly task: ListedTask;
}

/** A task that was just added has no values and no sub-tasks. */
const NEW_TASK = { subtaskValues: [], values: [] };
/** It has no company either, so a filter by trade hides it, even while the trades are loading. */
const NO_COMPANY: ReadonlySet<string> = new Set();

/**
 * Which tasks of a project the person sees: "open, done, all", "only mine" and the filters by field.
 * List, board and the line of active filters ask here, so they always agree. Provide it in the page,
 * with `TaskRows` and `TaskActions`.
 */
@Injectable()
class ShownTasks {
	private readonly filters = inject(FieldFilters);
	private readonly i18n = inject(I18n);
	private readonly rows = inject(TaskRows);
	private readonly session = inject(SessionStore);
	private readonly trades = inject(TradesSource);
	private readonly view = inject(ViewSettings);
	private readonly tag = computed(() => intlTag(this.i18n.locale()));

	/**
	 * @param project - A loaded project.
	 * @returns Its tasks that are shown, in its order. Reads signals, so a `computed` follows it.
	 */
	public of(project: ProjectDetail): ShownTask[] {
		const filters = this.filters.active(project);
		return project.tasks.flatMap((task) => {
			if (!this.isChosen(task)) return [];
			const match = matchOf(task, filters, this.tag(), this.trades.companies);
			return match === null ? [] : [{ found: match.subtasks, task }];
		});
	}

	/**
	 * @param project - A loaded project.
	 * @returns Whether its filters by field hide a task that was just added.
	 */
	public hidesNew(project: ProjectDetail): boolean {
		const filters = this.filters.active(project);
		// Without the trades the filter hides nothing until somebody loads them again.
		const companies = this.trades.failed() ? null : NO_COMPANY;
		return matchOf(NEW_TASK, filters, this.tag(), () => companies) === null;
	}

	/**
	 * @param task - A task.
	 * @returns Whether "open, done, all" and "only mine" let it through.
	 */
	private isChosen(task: ListedTask): boolean {
		const { onlyMine, show } = this.view.current();
		const me = this.session.me();
		if (onlyMine && (me === null || !isMine(task, me))) return false;
		return show === 'all' || this.rows.isDone(task) === (show === 'done');
	}
}

export { ShownTasks };
