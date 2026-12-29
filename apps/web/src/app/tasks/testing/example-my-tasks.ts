/* oxlint-disable typescript/prefer-readonly-parameter-types -- test data is mutable */
import type { MyTask } from '@wegweiser/shared';

import { EXAMPLE_PROJECT, exampleTask, SECTIONS, TASKS } from '#/projects/testing/example-project';
import { CHILD_ID } from '#/tasks/testing/example-task';

/** The ids of tasks that are not in the example project. */
const MY_TASKS = {
	bulb: 'aaaaaaaa-0000-4000-8000-000000000021',
	keys: 'aaaaaaaa-0000-4000-8000-000000000022',
	paint: 'aaaaaaaa-0000-4000-8000-000000000023',
} as const;

/** The project the person may only read. */
const STAIRS = { id: '5d2f6a0c-8a3e-4b6e-8f0a-2b1c9d7e4f22', name: 'Treppenhaus' } as const;

/**
 * @param id - The id of the task.
 * @param name - Its name.
 * @param changes - What differs from an open task the person may tick off.
 * @returns An invented task of "my tasks".
 */
function exampleMyTask(id: string, name: string, changes: Partial<MyTask> = {}): MyTask {
	return {
		...exampleTask(id, name),
		level: 'write',
		parentName: null,
		projectId: EXAMPLE_PROJECT.id,
		projectName: EXAMPLE_PROJECT.name,
		...changes,
	};
}

/** Open tasks as the API orders them: one overdue, two with a date to come, two without one. */
const EXAMPLE_MY_TASKS: MyTask[] = [
	exampleMyTask(TASKS.gutter, 'Dachrinne reinigen', {
		due: '2000-01-15',
		priority: 'high',
		subtasks: { done: 1, total: 3 },
	}),
	exampleMyTask(TASKS.hedge, 'Hecke schneiden', { due: '2999-01-15' }),
	exampleMyTask(CHILD_ID, 'Laub entfernen', {
		due: '2999-02-01',
		parentId: TASKS.gutter,
		parentName: 'Dachrinne reinigen',
		sectionId: null,
	}),
	exampleMyTask(MY_TASKS.bulb, 'Lampe im Keller tauschen', {
		level: 'read',
		projectId: STAIRS.id,
		projectName: STAIRS.name,
	}),
	exampleMyTask(MY_TASKS.keys, 'Schlüssel zählen'),
];

/** The done task that the filter adds. */
const DONE_TASK = exampleMyTask(TASKS.lawn, 'Rasen mähen', {
	completedAt: '2027-01-04T10:00:00.000Z',
	due: '2000-02-01',
	sectionId: SECTIONS.progress,
});

export { DONE_TASK, EXAMPLE_MY_TASKS, exampleMyTask, MY_TASKS };
