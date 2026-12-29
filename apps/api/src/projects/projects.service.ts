import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
	type AccessLevel,
	DEFAULT_LOCALE,
	type PersonRef,
	type ProjectDetail,
	type ProjectHistoryResponse,
	type ProjectSummary,
	ROLES,
	type RightsResponse,
	type SetRightsRequest,
	getTranslator,
	hasLevel,
} from '@wegweiser/shared';

import type { Principal } from '#/auth/principal';
import { ApiCodeException } from '#/common/api-error';
import { CLOCK, type Clock } from '#/common/clock';
import { appendAudit } from '#/db/audit';
import { DB, type Db } from '#/db/client';
import {
	type ProjectsRepository,
	type RoleLevels,
	createProjectsRepository,
} from '#/db/projects-repository';
import { createUsersRepository } from '#/db/users-repository';
import { ProjectAccess, projectLevel } from '#/projects/project-access';

// German order, so that "Ä" sorts with "A" and case does not matter.
const BY_NAME = new Intl.Collator('de-DE');

/** The levels of a project, to compare and to record. */
interface Rights {
	readonly roles: RoleLevels;
	readonly people: readonly Readonly<SetRightsRequest['people'][number]>[];
}

/** A change of one project, in its transaction. */
type Change = (repository: ProjectsRepository, tx: Db) => Promise<void>;

/**
 * @param people - People as projects show them.
 * @param personOf - The person of an entry.
 * @returns Them by name in German order; anonymized ones first.
 */
function byName<T>(people: readonly T[], personOf: (entry: T) => Readonly<PersonRef>): T[] {
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- `T` is the caller's
	return people.toSorted((a, b) => BY_NAME.compare(personOf(a).name ?? '', personOf(b).name ?? ''));
}

/**
 * @param rights - The levels of a project.
 * @returns Them in a fixed order: roles without access left out, people by id.
 */
function canonical(rights: Rights): { roles: RoleLevels; people: SetRightsRequest['people'] } {
	const roles = Object.fromEntries(
		ROLES.flatMap((role) => {
			const level = rights.roles[role];
			return level === null || level === undefined ? [] : [[role, level]];
		}),
	);
	const people = rights.people.toSorted((a, b) => a.id.localeCompare(b.id));
	return { people: people.map(({ id, level }) => ({ id, level })), roles };
}

/**
 * @param projectId - A project.
 * @returns The fields of an entry in the history about it.
 */
function about(projectId: string): { projectId: string; subject: { id: string; type: 'project' } } {
	return { projectId, subject: { id: projectId, type: 'project' } };
}

/**
 * Projects and their rights. Every change runs in one transaction with its entry in the audit
 * history; a change of an existing project locks it first and checks the rights inside, so that two
 * changes at once cannot both act on the same earlier state.
 */
@Injectable()
export class ProjectsService {
	private readonly projects: ProjectsRepository;

	public constructor(
		@Inject(DB) db: Db,
		@Inject(CLOCK) private readonly clock: Clock,
		@Inject(ProjectAccess) private readonly access: ProjectAccess,
	) {
		this.projects = createProjectsRepository(db);
	}

	/**
	 * @param principal - The signed-in person.
	 * @returns The projects they see, by name in German order; archived ones only with `manage`.
	 */
	public async list(principal: Principal): Promise<ProjectSummary[]> {
		const records = await this.projects.listFor(principal.userId);
		const visible = records.flatMap((record) => {
			const level = projectLevel(principal.roles, record.roleLevels, record.personLevel);
			const archived = record.archivedAt !== null;
			if (level === null || (archived && !hasLevel(level, 'manage'))) return [];
			const { id, name, openTasks } = record;
			return [{ archived, id, level, name, openTasks }];
		});
		return visible.toSorted((a: Readonly<ProjectSummary>, b: Readonly<ProjectSummary>) =>
			BY_NAME.compare(a.name, b.name),
		);
	}

	/**
	 * Creates a project with the default levels and three sections in the creator's language. The
	 * route checks `projects.create`.
	 *
	 * @param principal - The admin who creates it.
	 * @param name - The name.
	 * @returns The new project's id.
	 */
	public async create(principal: Principal, name: string): Promise<string> {
		return this.projects.transaction(async (repository, tx) => {
			const creator = await createUsersRepository(tx).findById(principal.userId);
			const t = await getTranslator(creator?.locale ?? DEFAULT_LOCALE);
			const id = await repository.create({
				createdBy: principal.userId,
				name,
				sectionNames: [
					t('projects.defaultSection.todo'),
					t('projects.defaultSection.inProgress'),
					t('projects.defaultSection.done'),
				],
			});
			await appendAudit(tx, {
				action: 'project.created',
				actorId: principal.userId,
				data: {},
				...about(id),
			});
			return id;
		});
	}

	/**
	 * @param principal - The signed-in person.
	 * @param projectId - The project.
	 * @returns The project with its sections.
	 */
	public async detail(principal: Principal, projectId: string): Promise<ProjectDetail> {
		const access = await this.access.require(principal, projectId, 'read');
		const project = await this.projects.findById(projectId);
		if (project === null) throw new ApiCodeException(HttpStatus.NOT_FOUND, 'not_found');
		const sections = await this.projects.sections(projectId);
		return { ...access, id: project.id, name: project.name, sections, tasks: [] };
	}

	/**
	 * @param principal - Someone with `manage`.
	 * @param projectId - The project.
	 * @param name - The new name. The same name changes nothing.
	 */
	public async rename(principal: Principal, projectId: string, name: string): Promise<void> {
		await this.change(principal, projectId, async (repository, tx) => {
			const project = await repository.findById(projectId);
			if (project?.name === name) return;
			await repository.rename(projectId, name);
			await appendAudit(tx, {
				action: 'project.renamed',
				actorId: principal.userId,
				data: {},
				...about(projectId),
			});
		});
	}

	/**
	 * Makes a project read-only and hides it from everyone without `manage`.
	 *
	 * @param principal - Someone with `manage`.
	 * @param projectId - The project.
	 */
	public async archive(principal: Principal, projectId: string): Promise<void> {
		await this.change(principal, projectId, async (repository, tx) => {
			await repository.setArchived(projectId, this.clock.now());
			await appendAudit(tx, {
				action: 'project.archived',
				actorId: principal.userId,
				data: {},
				...about(projectId),
			});
		});
	}

	/**
	 * Brings an archived project back, the only write it takes. An active project stays as it is.
	 *
	 * @param principal - Someone with `manage`.
	 * @param projectId - The project.
	 */
	public async restore(principal: Principal, projectId: string): Promise<void> {
		await this.projects.transaction(async (repository, tx) => {
			await repository.lock(projectId);
			const { archived } = await this.access.require(principal, projectId, 'manage', { tx });
			if (!archived) return;
			await repository.setArchived(projectId, null);
			await appendAudit(tx, {
				action: 'project.restored',
				actorId: principal.userId,
				data: {},
				...about(projectId),
			});
		});
	}

	/**
	 * @param principal - Someone with `manage`.
	 * @param projectId - The project.
	 * @returns The level per role and the exceptions.
	 */
	public async rights(principal: Principal, projectId: string): Promise<RightsResponse> {
		await this.access.require(principal, projectId, 'manage');
		const roles = await this.projects.roleLevels(projectId);
		const people = await this.projects.personLevels(projectId);
		const sorted = byName(
			people,
			(entry: { readonly person: Readonly<PersonRef> }) => entry.person,
		);
		return { people: sorted, roles };
	}

	/**
	 * Replaces the rights of a project: a role left out or null has no access, and a person left out
	 * has no exception. The admin role always keeps `manage`. The same rights again change nothing.
	 *
	 * @param principal - Someone with `manage`.
	 * @param projectId - The project.
	 * @param request - The new rights.
	 * @throws {ApiCodeException} 400 `invalid_request` for a new exception of a person who cannot be
	 *   chosen (unknown, deactivated or anonymized); an existing exception stays possible.
	 */
	public async setRights(principal: Principal, projectId: string, request: Rights): Promise<void> {
		await this.change(principal, projectId, async (repository, tx) => {
			const exceptions = await repository.personLevels(projectId);
			const before = canonical({
				people: exceptions.map(
					(entry: { readonly level: AccessLevel; readonly person: Readonly<PersonRef> }) => ({
						id: entry.person.id,
						level: entry.level,
					}),
				),
				roles: await repository.roleLevels(projectId),
			});
			const after = canonical({
				people: request.people,
				roles: { ...request.roles, admin: 'manage' },
			});
			const candidates = await repository.candidates(projectId);
			const known = new Set([
				...before.people.map(({ id }) => id),
				...candidates.map(({ person }) => person.id),
			]);
			if (after.people.some(({ id }) => !known.has(id))) {
				throw new ApiCodeException(HttpStatus.BAD_REQUEST, 'invalid_request');
			}
			if (JSON.stringify(before) === JSON.stringify(after)) return;
			await repository.replaceRights(projectId, after);
			await appendAudit(tx, {
				action: 'project.rights_changed',
				actorId: principal.userId,
				data: { after, before },
				...about(projectId),
			});
		});
	}

	/**
	 * @param principal - Someone with `read`.
	 * @param projectId - The project.
	 * @returns The active people who may read the project, by name, to choose from.
	 */
	public async people(principal: Principal, projectId: string): Promise<PersonRef[]> {
		await this.access.require(principal, projectId, 'read');
		const roleLevels = await this.projects.roleLevels(projectId);
		const candidates = await this.projects.candidates(projectId);
		const readers = candidates
			.filter((entry) => projectLevel(entry.roles, roleLevels, entry.personLevel) !== null)
			.map((entry) => entry.person);
		return byName(readers, (person) => person);
	}

	/**
	 * @param principal - Someone with `read`.
	 * @param projectId - The project.
	 * @returns The deleted tasks, newest first.
	 */
	public async history(
		principal: Principal,
		projectId: string,
	): Promise<ProjectHistoryResponse['entries']> {
		await this.access.require(principal, projectId, 'read');
		const entries = await this.projects.deletedTasks(projectId);
		return entries.map(({ actor, at, id, taskName }) => ({
			actor,
			at: at.toISOString(),
			id,
			taskName,
		}));
	}

	/**
	 * Runs a change of an active project by someone with `manage`.
	 *
	 * @param principal - The signed-in person.
	 * @param projectId - The project.
	 * @param change - The change and its entry in the history.
	 */
	private async change(principal: Principal, projectId: string, change: Change): Promise<void> {
		await this.projects.transaction(async (repository, tx) => {
			await repository.lock(projectId);
			await this.access.require(principal, projectId, 'manage', { tx, write: true });
			await change(repository, tx);
		});
	}
}
