/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import type { MeResponse, MoveTaskRequest, Priority, TaskSummary } from '@wegweiser/shared';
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
function sortTasks<T extends TaskSummary>(tasks: readonly T[], sort: TaskSort, tag: string): T[] {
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

interface Place {
	readonly id: string;
	/** The task it goes before; `null` means the end. */
	readonly before: string | null;
	/** Every task of the section, in the order of the project. */
	readonly all: readonly string[];
}

/**
 * The `index` of a move to the place a task was dropped on, counted like that of `indexAfterMove`.
 *
 * @param place - The task and where it goes.
 * @param place.id - The task.
 * @param place.before - The task it goes before, or `null`.
 * @param place.all - Every task of the section.
 * @returns The index; the end when `before` is not in the section.
 */
function indexBeforeDrop({ all, before, id }: Place): number {
	// Before itself: where it is now.
	if (before === id) return all.indexOf(id);
	const others = all.filter((other) => other !== id);
	return before !== null && others.includes(before) ? others.indexOf(before) : others.length;
}

interface Drop extends Place {
	/** The section dropped on. */
	readonly sectionId: string;
	/** Whether the order of the project is shown; otherwise a drop only changes the section. */
	readonly manual: boolean;
}

/**
 * @param drop - A task dropped on a section.
 * @param drop.id - The task.
 * @param drop.before - The task it was dropped before, or `null`.
 * @param drop.all - Every task of the section.
 * @param drop.sectionId - The section.
 * @param drop.manual - Whether the place within the section counts.
 * @returns The move to send, or `null` when the task stays where it is.
 */
function moveForDrop({ all, before, id, manual, sectionId }: Drop): MoveTaskRequest | null {
	const same = all.includes(id);
	if (!manual && same) return null;
	const index = indexBeforeDrop({ all, before: manual ? before : null, id });
	if (!same) return { index, sectionId };
	return index === all.indexOf(id) ? null : { index };
}

export { indexAfterMove, indexBeforeDrop, isMine, moveForDrop, sortTasks };
