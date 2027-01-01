import type { APIRequestContext } from '@playwright/test';
import {
	API_PATHS,
	projectDetailSchema,
	projectListResponseSchema,
	taskDetailSchema,
} from '@wegweiser/shared';

import { expect, test } from '#support/fixtures';

// Runs in the project `unique-names`, after all others. All specs share one database, and a list or a
// search shows what other tests made too: a name that two tests use makes them fail now and then,
// depending on which runs first. End every name with the run of the test (`run` in the specs).

/** A name in use: that of a project, or of a task or sub-task in it. */
interface Used {
	readonly name: string;
	/** The project, with its id: two may have the same name. */
	readonly project: string;
}

/**
 * @param request - The API client of the admin.
 * @param projectId - A project.
 * @returns The names of the project, its tasks and its sub-tasks.
 */
async function namesIn(request: APIRequestContext, projectId: string): Promise<Used[]> {
	const response = await request.get(`${API_PATHS.projects}/${projectId}`);
	const { name, tasks } = projectDetailSchema.parse(await response.json());
	const project = `${name} (${projectId})`;
	const used = [{ name, project }];
	for (const task of tasks) {
		used.push({ name: task.name, project });
		if (task.subtasks.total > 0) {
			const detail = await request.get(`${API_PATHS.tasks}/${task.id}`);
			const { children } = taskDetailSchema.parse(await detail.json());
			used.push(...children.map((child) => ({ name: child.name, project })));
		}
	}
	return used;
}

/**
 * Within one project a name may repeat: a copy of a task keeps it, and no two tests share a project.
 *
 * @param used - Names in use.
 * @returns Those that more than one project uses, each with the projects.
 */
function repeated(used: readonly Used[]): string[] {
	const projects = new Map<string, Set<string>>();
	for (const { name, project } of used) {
		projects.set(name, (projects.get(name) ?? new Set()).add(project));
	}
	return [...projects]
		.filter(([, where]) => where.size > 1)
		.map(([name, where]) => `${name}: ${[...where].join(', ')}`);
}

test('no two tests use the same name for a project or a task', async ({ request }) => {
	const response = await request.get(API_PATHS.projects);
	const { projects } = projectListResponseSchema.parse(await response.json());
	const used: Used[] = [];
	for (const { id } of projects) used.push(...(await namesIn(request, id)));

	expect(used.length).toBeGreaterThan(0);
	expect(repeated(used)).toStrictEqual([]);
});
