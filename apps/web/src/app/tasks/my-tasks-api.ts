import type { HttpResourceRef } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_PATHS, type MyTasksResponse, myTasksResponseSchema } from '@wegweiser/shared';

import { ProjectsApi } from '#/projects/projects-api';

/** Which further tasks are shown beside the open ones the person is responsible for. */
interface MyTasksFilter {
	readonly done: boolean;
	readonly involved: boolean;
}

/** The tasks of the signed-in person across all projects. */
@Injectable({ providedIn: 'root' })
class MyTasksApi {
	private readonly projects = inject(ProjectsApi);

	/**
	 * Call it in an injection context.
	 *
	 * @param filter - What to add; it may read signals. Without it, nothing.
	 * @returns The resource: open tasks in order, then the done ones. It loads again when the filter
	 *   changes and after every change of a task or project.
	 */
	public tasks(filter?: () => MyTasksFilter): HttpResourceRef<MyTasksResponse | undefined> {
		return this.projects.watch<MyTasksResponse>(
			() => {
				const { done, involved } = filter?.() ?? { done: false, involved: false };
				const query = [...(involved ? ['involved=true'] : []), ...(done ? ['done=true'] : [])].join(
					'&',
				);
				return query === '' ? API_PATHS.myTasks : `${API_PATHS.myTasks}?${query}`;
			},
			(body) => myTasksResponseSchema.parse(body),
		);
	}
}

export type { MyTasksFilter };
export { MyTasksApi };
