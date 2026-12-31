import { PRIORITIES } from '@wegweiser/shared';

import { BY_NAME } from '#/common/by-name';
import type { TaskRecord } from '#/db/tasks-repository';

// The order of tasks in lists across projects.

/** `-1` of a comparator: the first one comes first. */
const BEFORE = -1;

/** What the order depends on. */
type Ordered = Pick<TaskRecord, 'completedAt' | 'due' | 'id' | 'name' | 'priority'>;

/**
 * @param a - A task.
 * @param b - Another task.
 * @returns By due date (none last), then the higher priority, then the name. Tasks
 *   alike in all of that go by id, so that their order stays the same.
 */
function compareOpen(a: Ordered, b: Ordered): number {
	if (a.due !== b.due) {
		if (a.due === null) return 1;
		if (b.due === null) return BEFORE;
		// ISO dates sort as text.
		return a.due < b.due ? BEFORE : 1;
	}
	// `PRIORITIES` goes from the lowest to the highest.
	return (
		PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority) ||
		BY_NAME.compare(a.name, b.name) ||
		a.id.localeCompare(b.id)
	);
}

/**
 * @param a - A done task.
 * @param b - Another done task.
 * @returns The one completed later first, then by id.
 */
function compareDone(a: Ordered, b: Ordered): number {
	return (
		(b.completedAt?.getTime() ?? 0) - (a.completedAt?.getTime() ?? 0) || a.id.localeCompare(b.id)
	);
}

/**
 * @param tasks - Tasks.
 * @returns The open ones by due date, and the done ones, newest first.
 */
function inOrder<T extends Ordered>(tasks: readonly T[]): { open: T[]; done: T[] } {
	return {
		done: tasks.filter(({ completedAt }) => completedAt !== null).toSorted(compareDone),
		open: tasks.filter(({ completedAt }) => completedAt === null).toSorted(compareOpen),
	};
}

export { inOrder };
