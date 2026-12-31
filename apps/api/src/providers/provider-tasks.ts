import type { ProviderTask } from '@wegweiser/shared';

import type { Principal } from '#/auth/principal';
import type { Db } from '#/db/client';
import { createProvidersRepository } from '#/db/providers-repository';
import { visibleProjects } from '#/projects/project-access';
import { inOrder } from '#/tasks/task-order';

// Which tasks lie with a provider, as far as a person may see them. `providers.manage` alone shows
// no task: the person needs a level in its project.

/**
 * @param db - The database.
 * @param principal - The signed-in person.
 * @param providerId - The provider.
 * @returns The tasks and sub-tasks that name it, once each, of all projects the person has a level
 *   in, archived ones too: open ones first by due date, then done ones, newest first.
 */
async function listProviderTasks(
	db: Db,
	principal: Principal,
	providerId: string,
): Promise<ProviderTask[]> {
	const visible = await visibleProjects(db, principal);
	const projects = new Map(visible.map((project) => [project.id, project]));
	const found = await createProvidersRepository(db).tasksOf(providerId, [...projects.keys()]);
	const { done, open } = inOrder(found);
	return [...open, ...done].flatMap(({ completedAt, due, id, name, parentName, projectId }) => {
		const project = projects.get(projectId);
		if (project === undefined) return [];
		return [
			{
				completedAt: completedAt?.toISOString() ?? null,
				due,
				id,
				name,
				parentName,
				projectArchived: project.archivedAt !== null,
				projectId,
				projectName: project.name,
			},
		];
	});
}

/**
 * @param db - The database.
 * @param principal - The signed-in person.
 * @returns How many of the open tasks of `listProviderTasks` each provider has, without those of
 *   archived projects; a provider without any is left out.
 */
async function countOpenTasks(db: Db, principal: Principal): Promise<ReadonlyMap<string, number>> {
	const projects = await visibleProjects(db, principal);
	const active = projects.filter(({ archivedAt }) => archivedAt === null).map(({ id }) => id);
	return createProvidersRepository(db).openTaskCounts(active);
}

export { countOpenTasks, listProviderTasks };
