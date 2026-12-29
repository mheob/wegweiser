/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { type Provider, signal } from '@angular/core';
import type { MyTask } from '@wegweiser/shared';

import { MyTasksApi, type MyTasksFilter } from '#/tasks/my-tasks-api';
import { DONE_TASK, EXAMPLE_MY_TASKS } from '#/tasks/testing/example-my-tasks';

/** A `MyTasksApi` for stories: the list is given; a story changes it as a load would. */
class FakeMyTasksApi {
	public readonly list = signal<readonly MyTask[]>([]);

	public constructor(
		list: readonly MyTask[],
		private readonly state: 'error' | 'loading' | undefined,
	) {
		this.list.set(list);
	}

	public tasks(filter?: () => MyTasksFilter): object {
		return {
			error: (): Error | undefined => (this.state === 'error' ? new Error('list') : undefined),
			hasValue: (): boolean => this.state === undefined,
			value: () => ({
				tasks: this.list().filter((task) => task.completedAt === null || filter?.().done === true),
			}),
		};
	}

	/**
	 * What a load shows after a change.
	 *
	 * @param id - The task that was ticked off or reopened.
	 * @param completedAt - Its new state.
	 */
	public complete(id: string, completedAt: string | null): void {
		this.list.update((all) =>
			all.map((task) => (task.id === id ? { ...task, completedAt } : task)),
		);
	}
}

/**
 * @param list - The tasks, the done ones included.
 * @param state - A list that is still on its way, or that could not be loaded.
 * @param created - Receives the fake.
 * @returns A provider that puts the fake in place of `MyTasksApi`.
 */
function provideMyTasks(
	list: readonly MyTask[] = [...EXAMPLE_MY_TASKS, DONE_TASK],
	state?: 'error' | 'loading',
	created?: (fake: FakeMyTasksApi) => void,
): Provider {
	return {
		provide: MyTasksApi,
		useFactory: () => {
			const fake = new FakeMyTasksApi(list, state);
			created?.(fake);
			return fake;
		},
	};
}

export type { FakeMyTasksApi };
export { provideMyTasks };
