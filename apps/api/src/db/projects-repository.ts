import {
	type AccessLevel,
	DEFAULT_PROJECT_LEVELS,
	type PersonRef,
	ROLES,
	type Role,
} from '@wegweiser/shared';
import { and, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';

import type { Db } from '#/db/client';
import {
	projectPersonLevels,
	projectRoleLevels,
	projects,
	sections,
	taskEvents,
	tasks,
	userRoles,
	users,
} from '#/db/schema';

// Ids are `uuid` columns: Postgres refuses to compare one with text of another shape.
const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/iu;

/** The level per role; a role without one has no access. */
type RoleLevels = Readonly<Partial<Record<Role, AccessLevel | null>>>;

interface ProjectRecord {
	readonly id: string;
	readonly name: string;
	/** Null while the project is active. */
	readonly archivedAt: Readonly<Date> | null;
}

/** A project with what decides one person's level in it. */
interface ProjectListRecord extends ProjectRecord {
	readonly roleLevels: RoleLevels;
	readonly personLevel: AccessLevel | null;
	/** Open tasks and sub-tasks. */
	readonly openTasks: number;
}

/** A person who may still be chosen, with what decides their level in a project. */
interface CandidateRecord {
	readonly person: PersonRef;
	readonly roles: readonly Role[];
	readonly personLevel: AccessLevel | null;
}

/** An exception of a person, by id. */
interface PersonLevel {
	readonly id: string;
	readonly level: AccessLevel;
}

interface DeletedTaskRecord {
	readonly id: string;
	readonly at: Readonly<Date>;
	readonly actor: PersonRef;
	readonly taskName: string;
}

interface NewProject {
	readonly name: string;
	readonly createdBy: string;
	/** In their order. */
	readonly sectionNames: readonly string[];
}

/** The data access of projects. */
interface ProjectsRepository {
	/**
	 * Runs `fn` in one transaction, with a repository and the database of that transaction.
	 *
	 * @returns What `fn` returns, after the commit.
	 */
	readonly transaction: <T>(
		fn: (repository: ProjectsRepository, tx: Db) => Promise<T>,
	) => Promise<T>;
	/**
	 * Creates a project with `DEFAULT_PROJECT_LEVELS` and its sections. Only inside `transaction`.
	 *
	 * @returns The new project's id.
	 */
	readonly create: (input: NewProject) => Promise<string>;
	/**
	 * Makes other transactions that lock the same project wait until this one ends. Only inside
	 * `transaction`.
	 */
	readonly lock: (projectId: string) => Promise<void>;
	/** @returns The project, or `null`. Any string is safe: only a UUID can match. */
	readonly findById: (projectId: string) => Promise<ProjectRecord | null>;
	/** @returns Every project, unsorted, with what decides the person's level. */
	readonly listFor: (userId: string) => Promise<ProjectListRecord[]>;
	readonly roleLevels: (projectId: string) => Promise<RoleLevels>;
	/** @returns The person's exception, or `null`. */
	readonly personLevel: (projectId: string, userId: string) => Promise<AccessLevel | null>;
	/** @returns Every exception with its person, unsorted. */
	readonly personLevels: (
		projectId: string,
	) => Promise<{ level: AccessLevel; person: PersonRef }[]>;
	/** Replaces all levels of roles and people. Only inside `transaction`. */
	readonly replaceRights: (
		projectId: string,
		rights: { readonly roles: RoleLevels; readonly people: readonly PersonLevel[] },
	) => Promise<void>;
	readonly rename: (projectId: string, name: string) => Promise<void>;
	/** @param at - When the project was archived, or `null` to restore it. */
	readonly setArchived: (projectId: string, at: Readonly<Date> | null) => Promise<void>;
	/** @returns The sections in their order. */
	readonly sections: (projectId: string) => Promise<{ id: string; name: string }[]>;
	/** @returns The project of the section, or `null`. */
	readonly sectionProject: (sectionId: string) => Promise<string | null>;
	/** @returns The new section's id. */
	readonly addSection: (section: {
		readonly projectId: string;
		readonly name: string;
		readonly position: number;
	}) => Promise<string>;
	readonly renameSection: (sectionId: string, name: string) => Promise<void>;
	/** Numbers the sections from 0 in the given order. Only inside `transaction`. */
	readonly orderSections: (sectionIds: readonly string[]) => Promise<void>;
	/** Refused by the database while tasks are in the section. */
	readonly deleteSection: (sectionId: string) => Promise<void>;
	/** @returns Everyone who is neither deactivated nor anonymized, unsorted. */
	readonly candidates: (projectId: string) => Promise<CandidateRecord[]>;
	/** @returns For each of these projects, what `candidates` answers. */
	readonly candidatesOf: (
		projectIds: readonly string[],
	) => Promise<ReadonlyMap<string, readonly CandidateRecord[]>>;
	/** @returns The deleted tasks, newest first. */
	readonly deletedTasks: (projectId: string) => Promise<DeletedTaskRecord[]>;
}

/** The columns of a person for `personRef`. */
const PERSON_COLUMNS = {
	anonymizedAt: users.anonymizedAt,
	deactivatedAt: users.deactivatedAt,
	id: users.id,
	name: users.name,
};

/** The `PERSON_COLUMNS` of a person, as selected. */
interface PersonRow {
	readonly anonymizedAt: Readonly<Date> | null;
	readonly deactivatedAt: Readonly<Date> | null;
	readonly id: string;
	readonly name: string;
}

/**
 * @param row - The `PERSON_COLUMNS` of a person.
 * @returns The person as projects and tasks show them.
 */
function personRef(row: PersonRow): PersonRef {
	const anonymized = row.anonymizedAt !== null;
	return {
		active: !anonymized && row.deactivatedAt === null,
		id: row.id,
		name: anonymized ? null : row.name,
	};
}

/**
 * @param rows - Rows of `project_role_levels` of one project.
 * @returns The level per role, in the order of `ROLES`.
 */
function levelsByRole(
	rows: readonly { readonly role: Role; readonly level: AccessLevel }[],
): RoleLevels {
	const levels: Partial<Record<Role, AccessLevel>> = {};
	for (const role of ROLES) {
		const row = rows.find((entry) => entry.role === role);
		if (row !== undefined) levels[role] = row.level;
	}
	return levels;
}

/**
 * @param db - The database, or a transaction: the queries run one after another.
 * @param userId - The person.
 * @returns Every project with what decides the person's level.
 */
async function listProjects(db: Db, userId: string): Promise<ProjectListRecord[]> {
	const rows = await db
		.select({ archivedAt: projects.archivedAt, id: projects.id, name: projects.name })
		.from(projects);
	const roleRows = await db.select().from(projectRoleLevels);
	const own = await db
		.select()
		.from(projectPersonLevels)
		.where(eq(projectPersonLevels.userId, userId));
	const open = await db
		.select({ openTasks: count(), projectId: tasks.projectId })
		.from(tasks)
		.where(isNull(tasks.completedAt))
		.groupBy(tasks.projectId);
	return rows.map(({ archivedAt, id, name }: Readonly<ProjectRecord>) => ({
		archivedAt,
		id,
		name,
		openTasks: open.find((row) => row.projectId === id)?.openTasks ?? 0,
		personLevel: own.find((row) => row.projectId === id)?.level ?? null,
		roleLevels: levelsByRole(roleRows.filter((row) => row.projectId === id)),
	}));
}

/**
 * @param db - The database, or a transaction: the queries run one after another.
 * @param projectIds - The projects.
 * @returns For each project, everyone who may still be chosen.
 */
async function listCandidates(
	db: Db,
	projectIds: readonly string[],
): Promise<Map<string, CandidateRecord[]>> {
	const people = await db
		.select(PERSON_COLUMNS)
		.from(users)
		.where(and(isNull(users.deactivatedAt), isNull(users.anonymizedAt)));
	const roles = await db.select({ role: userRoles.role, userId: userRoles.userId }).from(userRoles);
	const exceptions = await db
		.select()
		.from(projectPersonLevels)
		.where(inArray(projectPersonLevels.projectId, [...projectIds]));
	const candidatesIn = (projectId: string): CandidateRecord[] =>
		people.map((row: PersonRow) => ({
			person: personRef(row),
			personLevel:
				exceptions.find((entry) => entry.projectId === projectId && entry.userId === row.id)
					?.level ?? null,
			roles: roles.filter((entry) => entry.userId === row.id).map((entry) => entry.role),
		}));
	return new Map(projectIds.map((projectId) => [projectId, candidatesIn(projectId)]));
}

/**
 * Creates the repository on a database, or on a transaction of the caller.
 *
 * @param db - The database.
 * @returns The repository.
 */
function createProjectsRepository(db: Db): ProjectsRepository {
	return {
		async addSection(section) {
			const [{ id }] = await db.insert(sections).values(section).returning({ id: sections.id });
			return id;
		},

		async candidates(projectId) {
			const found = await listCandidates(db, [projectId]);
			return found.get(projectId) ?? [];
		},

		async candidatesOf(projectIds) {
			return listCandidates(db, projectIds);
		},

		async create(input) {
			const [{ id }] = await db
				.insert(projects)
				.values({ createdBy: input.createdBy, name: input.name })
				.returning({ id: projects.id });
			const levels = ROLES.flatMap((role) => {
				const level = DEFAULT_PROJECT_LEVELS[role];
				return level === null ? [] : [{ level, projectId: id, role }];
			});
			await db.insert(projectRoleLevels).values(levels);
			await db
				.insert(sections)
				.values(input.sectionNames.map((name, position) => ({ name, position, projectId: id })));
			return id;
		},

		async deleteSection(sectionId) {
			await db.delete(sections).where(eq(sections.id, sectionId));
		},

		async deletedTasks(projectId) {
			const rows = await db
				.select({
					...PERSON_COLUMNS,
					eventId: taskEvents.id,
					occurredAt: taskEvents.occurredAt,
					taskName: sql<string>`${taskEvents.data} ->> 'name'`,
				})
				.from(taskEvents)
				.innerJoin(users, eq(users.id, taskEvents.actorId))
				.where(and(eq(taskEvents.projectId, projectId), eq(taskEvents.kind, 'deleted')))
				.orderBy(desc(taskEvents.id));
			return rows.map(
				(
					row: PersonRow & {
						readonly eventId: bigint;
						readonly occurredAt: Readonly<Date>;
						readonly taskName: string;
					},
				) => ({
					actor: personRef(row),
					at: row.occurredAt,
					id: String(row.eventId),
					taskName: row.taskName,
				}),
			);
		},

		async findById(projectId) {
			if (!UUID.test(projectId)) return null;
			const rows = await db
				.select({ archivedAt: projects.archivedAt, id: projects.id, name: projects.name })
				.from(projects)
				.where(eq(projects.id, projectId));
			return rows.at(0) ?? null;
		},

		async listFor(userId) {
			return listProjects(db, userId);
		},

		async lock(projectId) {
			if (!UUID.test(projectId)) return;
			await db
				.select({ id: projects.id })
				.from(projects)
				.where(eq(projects.id, projectId))
				.for('update');
		},

		async orderSections(sectionIds) {
			for (const [position, id] of sectionIds.entries()) {
				// oxlint-disable-next-line no-await-in-loop -- one transaction has one connection
				await db.update(sections).set({ position }).where(eq(sections.id, id));
			}
		},

		async personLevel(projectId, userId) {
			const rows = await db
				.select({ level: projectPersonLevels.level })
				.from(projectPersonLevels)
				.where(
					and(eq(projectPersonLevels.projectId, projectId), eq(projectPersonLevels.userId, userId)),
				);
			return rows.at(0)?.level ?? null;
		},

		async personLevels(projectId) {
			const rows = await db
				.select({ ...PERSON_COLUMNS, level: projectPersonLevels.level })
				.from(projectPersonLevels)
				.innerJoin(users, eq(users.id, projectPersonLevels.userId))
				.where(eq(projectPersonLevels.projectId, projectId));
			return rows.map((row: PersonRow & { readonly level: AccessLevel }) => ({
				level: row.level,
				person: personRef(row),
			}));
		},

		async rename(projectId, name) {
			await db.update(projects).set({ name }).where(eq(projects.id, projectId));
		},

		async renameSection(sectionId, name) {
			await db.update(sections).set({ name }).where(eq(sections.id, sectionId));
		},

		async replaceRights(projectId, rights) {
			await db.delete(projectRoleLevels).where(eq(projectRoleLevels.projectId, projectId));
			await db.delete(projectPersonLevels).where(eq(projectPersonLevels.projectId, projectId));
			const roles = ROLES.flatMap((role) => {
				const level = rights.roles[role];
				return level === null || level === undefined ? [] : [{ level, projectId, role }];
			});
			if (roles.length > 0) await db.insert(projectRoleLevels).values(roles);
			const people = rights.people.map(({ id, level }) => ({ level, projectId, userId: id }));
			if (people.length > 0) await db.insert(projectPersonLevels).values(people);
		},

		async roleLevels(projectId) {
			const rows = await db
				.select({ level: projectRoleLevels.level, role: projectRoleLevels.role })
				.from(projectRoleLevels)
				.where(eq(projectRoleLevels.projectId, projectId));
			return levelsByRole(rows);
		},

		async sectionProject(sectionId) {
			const rows = await db
				.select({ projectId: sections.projectId })
				.from(sections)
				.where(eq(sections.id, sectionId));
			return rows.at(0)?.projectId ?? null;
		},

		async sections(projectId) {
			return db
				.select({ id: sections.id, name: sections.name })
				.from(sections)
				.where(eq(sections.projectId, projectId))
				.orderBy(sections.position);
		},

		async setArchived(projectId, at) {
			await db.update(projects).set({ archivedAt: at }).where(eq(projects.id, projectId));
		},

		async transaction(fn) {
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's transaction, a class
			return db.transaction(async (tx) => fn(createProjectsRepository(tx), tx));
		},
	};
}

export type { CandidateRecord, PersonRow, ProjectListRecord, ProjectsRepository, RoleLevels };
export { createProjectsRepository, PERSON_COLUMNS, personRef };
