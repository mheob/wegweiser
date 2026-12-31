import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
	type AccessLevel,
	DEFAULT_PROJECT_LEVELS,
	type Role,
	hasLevel,
	resolveAccessLevel,
} from '@wegweiser/shared';

import type { Principal } from '#/auth/principal';
import { ApiCodeException } from '#/common/api-error';
import { DB, type Db } from '#/db/client';
import {
	type ProjectListRecord,
	type RoleLevels,
	createProjectsRepository,
} from '#/db/projects-repository';

/** What a person may do in a project. */
interface Access {
	readonly level: AccessLevel;
	readonly archived: boolean;
}

interface RequireOptions {
	/** The request changes something, which an archived project refuses. */
	readonly write?: boolean;
	/** The transaction of the change, so that the check and the change see the same. */
	readonly tx?: Db;
}

/**
 * The level of a person in a project. The admin level is always the default one (`manage`),
 * whatever the stored levels say or leave out.
 *
 * @param roles - The person's roles.
 * @param roleLevels - The project's level per role.
 * @param personLevel - The person's exception, which only raises.
 * @returns The level, or `null` for no access.
 */
function projectLevel(
	roles: readonly Role[],
	roleLevels: RoleLevels,
	personLevel: AccessLevel | null,
): AccessLevel | null {
	return resolveAccessLevel({
		personLevel,
		roleLevels: { ...roleLevels, admin: DEFAULT_PROJECT_LEVELS.admin },
		roles,
		visibility: 'all',
	});
}

/** A project with the person's level in it. */
type VisibleProject = ProjectListRecord & { readonly level: AccessLevel };

/**
 * @param db - The database.
 * @param principal - The signed-in person.
 * @returns Every project the person has a level in, archived ones too, unsorted.
 */
async function visibleProjects(db: Db, principal: Principal): Promise<VisibleProject[]> {
	const all = await createProjectsRepository(db).listFor(principal.userId);
	return all.flatMap((project: Readonly<ProjectListRecord>) => {
		const level = projectLevel(principal.roles, project.roleLevels, project.personLevel);
		return level === null ? [] : [{ ...project, level }];
	});
}

/** The one check of a person's rights in a project. Every route of a project goes through it. */
@Injectable()
class ProjectAccess {
	public constructor(@Inject(DB) private readonly db: Db) {}

	/**
	 * @param principal - The signed-in person.
	 * @param projectId - The project.
	 * @param needed - The level the request needs.
	 * @param options - Whether it writes, and in which transaction.
	 * @returns The person's level and whether the project is archived.
	 * @throws {ApiCodeException} 404 `not_found` for an unknown project and without any level (who
	 *   has none does not learn that it exists), 403 `forbidden` for a lower level, 409
	 *   `project_archived` for a write on an archived project.
	 */
	// oxlint-disable-next-line max-params -- who, where and how much; the options are optional
	public async require(
		principal: Principal,
		projectId: string,
		needed: AccessLevel,
		options: RequireOptions = {},
	): Promise<Access> {
		const repository = createProjectsRepository(options.tx ?? this.db);
		const project = await repository.findById(projectId);
		const level =
			project === null
				? null
				: projectLevel(
						principal.roles,
						await repository.roleLevels(projectId),
						await repository.personLevel(projectId, principal.userId),
					);
		if (project === null || level === null) {
			throw new ApiCodeException(HttpStatus.NOT_FOUND, 'not_found');
		}
		if (!hasLevel(level, needed)) throw new ApiCodeException(HttpStatus.FORBIDDEN, 'forbidden');
		const archived = project.archivedAt !== null;
		if (options.write === true && archived) {
			throw new ApiCodeException(HttpStatus.CONFLICT, 'project_archived');
		}
		return { archived, level };
	}
}

export type { Access, RequireOptions };
export { ProjectAccess, projectLevel, visibleProjects };
