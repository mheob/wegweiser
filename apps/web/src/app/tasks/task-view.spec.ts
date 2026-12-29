/* oxlint-disable typescript/prefer-readonly-parameter-types -- test data is mutable */
import type { TaskSummary } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { indexAfterMove, sortTasks } from '#/tasks/task-view';

const task = (id: string, changes: Partial<TaskSummary> = {}): TaskSummary => ({
	completedAt: null,
	due: null,
	id,
	name: id,
	parentId: null,
	priority: 'none',
	responsible: [],
	sectionId: 's',
	subtasks: { done: 0, total: 0 },
	...changes,
});

const ids = (tasks: readonly TaskSummary[]): string[] => tasks.map((entry) => entry.id);

describe(sortTasks, () => {
	const tasks = [
		task('b', { priority: 'low' }),
		task('ä', { due: '2027-02-01', priority: 'high' }),
		task('c', { due: '2027-01-01' }),
		task('d', { priority: 'high' }),
	];

	it('keeps the order of the project for manual', () => {
		expect(ids(sortTasks(tasks, 'manual', 'de-DE'))).toStrictEqual(['b', 'ä', 'c', 'd']);
	});

	it('sorts by due date, without a date last', () => {
		expect(ids(sortTasks(tasks, 'due', 'de-DE'))).toStrictEqual(['c', 'ä', 'b', 'd']);
	});

	it('sorts by priority, high first', () => {
		expect(ids(sortTasks(tasks, 'priority', 'de-DE'))).toStrictEqual(['ä', 'd', 'b', 'c']);
	});

	it('sorts by name as the language does', () => {
		expect(ids(sortTasks(tasks, 'name', 'de-DE'))).toStrictEqual(['ä', 'b', 'c', 'd']);
	});
});

describe(indexAfterMove, () => {
	// The server counts the index among the other tasks of the section, hidden ones included.
	const all = ['a', 'done1', 'b', 'done2', 'c'];
	const visible = ['a', 'b', 'c'];

	it('puts a task above the visible one before it', () => {
		expect(indexAfterMove({ all, direction: 'up', id: 'c', visible })).toBe(2);
		expect(indexAfterMove({ all, direction: 'up', id: 'b', visible })).toBe(0);
	});

	it('puts a task below the visible one after it', () => {
		expect(indexAfterMove({ all, direction: 'down', id: 'a', visible })).toBe(2);
		expect(indexAfterMove({ all, direction: 'down', id: 'b', visible })).toBe(4);
	});

	it('is null at the end of the visible list', () => {
		expect(indexAfterMove({ all, direction: 'up', id: 'a', visible })).toBeNull();
		expect(indexAfterMove({ all, direction: 'down', id: 'c', visible })).toBeNull();
	});
});
