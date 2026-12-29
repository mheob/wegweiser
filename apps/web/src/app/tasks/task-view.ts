/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import type { MeResponse, Priority, TaskSummary } from '@wegweiser/shared';
import { PRIORITIES } from '@wegweiser/shared';

import type { TaskSort } from '#/tasks/view-settings';

/** Sorts a task without a date after every date. */
const NO_DATE = '9999-99-99';

const rank = (priority: Priority): number => PRIORITIES.indexOf(priority);

/**
 * @param tasks - Tasks in the order of the project.
 * @param sort - The order the person chose.
 * @param tag - The BCP 47 tag names are compared in.
 * @returns A sorted copy; tasks that compare equal keep the order of the project.
 */
function sortTasks(tasks: readonly TaskSummary[], sort: TaskSort, tag: string): TaskSummary[] {
	const collator = new Intl.Collator(tag);
	const compare: Readonly<Record<TaskSort, (a: TaskSummary, b: TaskSummary) => number>> = {
		due: (a, b) => (a.due ?? NO_DATE).localeCompare(b.due ?? NO_DATE),
		manual: () => 0,
		name: (a, b) => collator.compare(a.name, b.name),
		priority: (a, b) => rank(b.priority) - rank(a.priority),
	};
	// oxlint-disable-next-line unicorn/no-array-sort -- a copy; the web app targets ES2022, without `toSorted`
	return [...tasks].sort(compare[sort]);
}

/**
 * @param task - A task.
 * @param me - The signed-in person.
 * @returns Whether the person is responsible, by name or through one of their roles.
 */
function isMine(task: TaskSummary, me: MeResponse): boolean {
	return task.responsible.some((entry) =>
		entry.kind === 'role' ? me.roles.includes(entry.role) : entry.person.id === me.id,
	);
}

interface Step {
	readonly id: string;
	readonly direction: 'down' | 'up';
	/** Every task of the section, in the order of the project. */
	readonly all: readonly string[];
	/** Those the person sees, in the same order. */
	readonly visible: readonly string[];
}

/**
 * The `index` of a move by one visible place. The server counts it among the other tasks of the
 * section, the hidden ones included.
 *
 * @param step - The task, the direction and the section.
 * @param step.id - The task.
 * @param step.direction - Up or down.
 * @param step.all - Every task of the section.
 * @param step.visible - The visible ones.
 * @returns The index, or `null` when there is no visible task in that direction.
 */
function indexAfterMove({ all, direction, id, visible }: Step): number | null {
	const down = direction === 'down';
	const at = visible.indexOf(id);
	const wanted = down ? at + 1 : at - 1;
	const neighbor = visible.find((_, position) => position === wanted);
	if (neighbor === undefined) return null;
	const others = all.filter((other) => other !== id);
	return others.indexOf(neighbor) + (down ? 1 : 0);
}

export { indexAfterMove, isMine, sortTasks };
