import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
	type ProviderNamesResponse,
	type SetFieldValueRequest,
	type TaskFieldParam,
	hasAppPermission,
} from '@wegweiser/shared';

import type { Principal } from '#/auth/principal';
import { ApiCodeException } from '#/common/api-error';
import { BY_NAME } from '#/common/by-name';
import { DB, type Db } from '#/db/client';
import { type FieldRecord, VALUE_COLUMNS, createFieldsRepository } from '#/db/fields-repository';
import { createProjectsRepository } from '#/db/projects-repository';
import { createProvidersRepository } from '#/db/providers-repository';
import { type TaskRecord, createTasksRepository } from '#/db/tasks-repository';
import { recordAmountChange } from '#/fields/amount-changes';
import { ProjectAccess } from '#/projects/project-access';
import { assignablePeople } from '#/tasks/task-people';

/** A new value, to read only. */
type NewValue = Readonly<SetFieldValueRequest>;

/** A task and one of the fields of its project. */
interface Place {
	readonly task: TaskRecord;
	readonly field: FieldRecord;
}

/**
 * @returns The answer for what does not exist, and for what the person must not learn of.
 */
function notFound(): ApiCodeException {
	return new ApiCodeException(HttpStatus.NOT_FOUND, 'not_found');
}

/**
 * @param tx - The transaction of the change.
 * @param projectId - The project.
 * @param userId - A person.
 * @returns Whether the person may be chosen there.
 */
async function isAssignable(tx: Db, projectId: string, userId: string): Promise<boolean> {
	const assignable = await assignablePeople(tx, projectId);
	return assignable.has(userId);
}

/**
 * Checks that a value that is not there yet can be chosen.
 *
 * @param tx - The transaction of the change, with the project locked.
 * @param place - The task and the field.
 * @param place.field - The field.
 * @param place.task - The task.
 * @param request - The new value.
 * @param request.type - Its type, which is the field's.
 * @param request.value - The value.
 * @throws {ApiCodeException} 404 `not_found` for an option the field does not have, 409
 *   `not_assignable` for a person who cannot see the project and for a provider that is archived or
 *   gone.
 */
async function requireAvailable(
	tx: Db,
	{ field, task }: Place,
	{ type, value }: NewValue,
): Promise<void> {
	if (value === null) return;
	if (type === 'choice' && !field.options.some(({ id }) => id === value)) throw notFound();
	const isRefused =
		(type === 'person' && !(await isAssignable(tx, task.projectId, value))) ||
		(type === 'provider' && !(await createProvidersRepository(tx).lockForChoice(value)));
	if (isRefused) throw new ApiCodeException(HttpStatus.CONFLICT, 'not_assignable');
}

/** A change of a value, once it is stored. */
interface Changed {
	readonly actorId: string;
	readonly place: Place;
	/** The amount there was, null for none and for any other type. */
	readonly before: number | null;
	readonly request: NewValue;
}

/**
 * Records a change: of an amount in the audit history only, any other in the history of the task,
 * which names the field and not the value.
 *
 * @param tx - The transaction of the change.
 * @param changed - What changed.
 */
async function record(tx: Db, changed: Changed): Promise<void> {
	const { actorId, before, place, request } = changed;
	const { id: taskId, projectId } = place.task;
	const { id: fieldId } = place.field;
	if (request.type === 'amount') {
		const change = { after: request.value, before, fieldId, taskId };
		await recordAmountChange(tx, { actorId, projectId }, change);
		return;
	}
	const event = { actorId, data: { field: fieldId }, kind: 'field' as const, projectId, taskId };
	await createTasksRepository(tx).recordEvent(event);
}

/**
 * Stores and records a value, unless the task has it already.
 *
 * @param tx - The transaction of the change, with the project locked.
 * @param actorId - Who changes it.
 * @param place - The task and the field.
 * @param request - The new value, of the type of the field.
 * @throws {ApiCodeException} As `requireAvailable`.
 */
// oxlint-disable-next-line max-params -- who, where and what
async function store(tx: Db, actorId: string, place: Place, request: NewValue): Promise<void> {
	const { field, task } = place;
	const repository = createFieldsRepository(tx);
	const values = await repository.values(task.id);
	const present = values.find(({ fieldId }) => fieldId === field.id);
	if ((present?.[VALUE_COLUMNS[field.type]] ?? null) === request.value) return;
	await requireAvailable(tx, place, request);
	await repository.setValue(task.id, field.id, request);
	await record(tx, { actorId, before: present?.cents ?? null, place, request });
}

/**
 * @param tx - The transaction of the change.
 * @param principal - The signed-in person.
 * @param projectId - The project of a task.
 * @param fieldId - A field.
 * @returns The field.
 * @throws {ApiCodeException} 404 `not_found` for a field that is not in the project, and alike for an
 *   amount field without `amounts.read`.
 */
// oxlint-disable-next-line max-params -- who, and which field of which project
async function fieldFor(
	tx: Db,
	principal: Principal,
	projectId: string,
	fieldId: string,
): Promise<FieldRecord> {
	const fields = await createFieldsRepository(tx).ofProject(projectId);
	const field = fields.find(({ id }) => id === fieldId);
	const canReadAmounts = hasAppPermission(principal.roles, 'amounts.read');
	if (field === undefined || (field.type === 'amount' && !canReadAmounts)) throw notFound();
	return field;
}

/** The values of the fields of a project on its tasks and sub-tasks. */
@Injectable()
export class FieldValuesService {
	public constructor(
		@Inject(DB) private readonly db: Db,
		@Inject(ProjectAccess) private readonly access: ProjectAccess,
	) {}

	/**
	 * @param principal - Someone with `write`.
	 * @param projectId - The project, which may be archived.
	 * @returns The providers its provider fields can be set to, by company in German order; none when
	 *   it has no such field. Only their names: the person need not have `providers.manage`.
	 */
	public async providerNames(
		principal: Principal,
		projectId: string,
	): Promise<ProviderNamesResponse['providers']> {
		await this.access.require(principal, projectId, 'write');
		const fields = await createFieldsRepository(this.db).ofProject(projectId);
		if (!fields.some(({ type }) => type === 'provider')) return [];
		const names = await createProvidersRepository(this.db).activeNames();
		return names.toSorted(
			(a, b) => BY_NAME.compare(a.company, b.company) || a.id.localeCompare(b.id),
		);
	}

	/**
	 * Sets or empties a field of a task and records it. The same value again changes and records
	 * nothing, so a person or provider that can no longer be chosen may stay.
	 *
	 * @param principal - Someone with `write`, and with `amounts.read` for an amount field.
	 * @param ids - The task and the field.
	 * @param request - The type of the field and the value; null empties it.
	 * @throws {ApiCodeException} 404 `not_found` for a field that is not in the project of the task,
	 *   and alike for an amount field without the right, 400 `invalid_request` for a value of another
	 *   type, and as `requireAvailable`.
	 */
	public async set(
		principal: Principal,
		ids: Readonly<TaskFieldParam>,
		request: NewValue,
	): Promise<void> {
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's transaction, a class
		await this.db.transaction(async (tx) => {
			const place = await this.lockedPlace(tx, principal, ids);
			// Only now: before, it would tell that there is an amount field.
			if (place.field.type !== request.type) {
				throw new ApiCodeException(HttpStatus.BAD_REQUEST, 'invalid_request');
			}
			await store(tx, principal.userId, place, request);
		});
	}

	/**
	 * @param tx - The transaction of the change.
	 * @param principal - The signed-in person.
	 * @param ids - The task and the field.
	 * @returns Both, with the project locked and writable.
	 * @throws {ApiCodeException} As `ProjectAccess.require`, and 404 `not_found` for an unknown task
	 *   and for a field that is not in its project or that the person must not learn of.
	 */
	private async lockedPlace(
		tx: Db,
		principal: Principal,
		ids: Readonly<TaskFieldParam>,
	): Promise<Place> {
		const tasks = createTasksRepository(tx);
		const found = await tasks.findById(ids.id);
		if (found === null) throw notFound();
		const { projectId } = found;
		await createProjectsRepository(tx).lock(projectId);
		await this.access.require(principal, projectId, 'write', { tx, write: true });
		// Read after the lock: another change may have deleted the task or the field meanwhile.
		const task = await tasks.findById(ids.id);
		if (task === null) throw notFound();
		const field = await fieldFor(tx, principal, projectId, ids.fieldId);
		return { field, task };
	}
}
