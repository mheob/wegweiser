import type { PersonRef } from '@wegweiser/shared';

import type { Db } from '#/db/client';
import {
	type CandidateRecord,
	type RoleLevels,
	createProjectsRepository,
} from '#/db/projects-repository';
import { projectLevel } from '#/projects/project-access';

// Who may be chosen for the tasks of a project, and how the project sees the people on them.

/**
 * @param candidates - Everyone who may still be chosen somewhere, with their level in one project.
 * @param roleLevels - That project's level per role.
 * @returns The ids of those who may be chosen there: with any level.
 */
function withAccess(
	candidates: readonly Readonly<CandidateRecord>[],
	roleLevels: RoleLevels,
): Set<string> {
	return new Set(
		candidates
			.filter((entry) => projectLevel(entry.roles, roleLevels, entry.personLevel) !== null)
			.map((entry) => entry.person.id),
	);
}

/**
 * @param db - The database, or a transaction.
 * @param projectId - A project.
 * @returns The ids of the people who may be chosen: with any level, neither deactivated nor
 *   anonymized.
 */
async function assignablePeople(db: Db, projectId: string): Promise<Set<string>> {
	const repository = createProjectsRepository(db);
	const roleLevels = await repository.roleLevels(projectId);
	return withAccess(await repository.candidates(projectId), roleLevels);
}

/**
 * @param found - The people on the shown tasks.
 * @param assignable - Who may be chosen in the project.
 * @returns The people by id, marked as the project sees them.
 */
function asSeen(
	found: readonly PersonRef[],
	assignable: ReadonlySet<string>,
): ReadonlyMap<string, Readonly<PersonRef>> {
	return new Map(
		found.map(({ id, name }: Readonly<PersonRef>) => [
			id,
			{ active: assignable.has(id), id, name },
		]),
	);
}

export { asSeen, assignablePeople, withAccess };
