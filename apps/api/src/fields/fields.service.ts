import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
	type CreateFieldRequest,
	MAX_FIELDS,
	MAX_OPTIONS,
	type ProjectField,
	type UpdateFieldRequest,
	hasAppPermission,
	sameName,
} from '@wegweiser/shared';

import type { Principal } from '#/auth/principal';
import { ApiCodeException } from '#/common/api-error';
import { appendAudit } from '#/db/audit';
import { DB, type Db } from '#/db/client';
import {
	type FieldRecord,
	type FieldsRepository,
	type OptionRecord,
	createFieldsRepository,
} from '#/db/fields-repository';
import { createProjectsRepository } from '#/db/projects-repository';
import { ProjectAccess } from '#/projects/project-access';

/** A field or an option among those beside it. */
type Named = OptionRecord;

/** The fields of a locked project, to change them. */
interface Locked {
	readonly projectId: string;
	/** In their order. */
	readonly fields: readonly FieldRecord[];
	readonly repository: FieldsRepository;
	readonly tx: Db;
}

/**
 * @param found - What was looked up.
 * @returns It.
 * @throws {ApiCodeException} 404 `not_found` when there is none.
 */
function required<T>(found: T | null | undefined): T {
	if (found === null || found === undefined) {
		throw new ApiCodeException(HttpStatus.NOT_FOUND, 'not_found');
	}
	return found;
}

/**
 * @param others - The fields of the project, or the options of the field, beside the one named.
 * @param name - Its new name.
 * @throws {ApiCodeException} 409 `name_taken`.
 */
function requireFreeName(others: readonly Named[], name: string): void {
	if (others.some((other) => sameName(other.name, name))) {
		throw new ApiCodeException(HttpStatus.CONFLICT, 'name_taken');
	}
}

/**
 * @param present - The fields of the project, or the options of the field.
 * @param name - The name of a new one.
 * @param max - The most there may be.
 * @throws {ApiCodeException} 409 `limit_reached` or `name_taken`.
 */
function requireRoom(present: readonly Named[], name: string, max: number): void {
	if (present.length >= max) throw new ApiCodeException(HttpStatus.CONFLICT, 'limit_reached');
	requireFreeName(present, name);
}

/**
 * @param used - On how many tasks there is a value now.
 * @param confirmed - The number the person was told, null when they were told none.
 * @throws {ApiCodeException} 409 `usage_changed` when more would go than the person knows of.
 */
function requireConfirmed(used: number, confirmed: number | null): void {
	if (confirmed === null || used > confirmed) {
		throw new ApiCodeException(HttpStatus.CONFLICT, 'usage_changed');
	}
}

/**
 * @param present - The fields of the project, or the options of the field.
 * @param id - One of them.
 * @returns The others in their order.
 */
function without(present: readonly Named[], id: string): Named[] {
	return present.filter((entry) => entry.id !== id);
}

/**
 * @param entries - Fields or options.
 * @returns Their ids.
 */
function idsOf(entries: readonly Named[]): string[] {
	return entries.map(({ id }) => id);
}

/** Fields or options as the repository changes them. */
interface Changing {
	readonly rename: (id: string, name: string) => Promise<void>;
	readonly order: (ids: readonly string[]) => Promise<void>;
}

/**
 * Renames and moves a field or an option, as far as the changes say so.
 *
 * @param present - The fields of the project, or the options of the field.
 * @param id - The one that changes.
 * @param changes - Its new name and its new place; a place past the end is the end.
 * @param changing - How to store it.
 * @throws {ApiCodeException} 409 `name_taken`.
 */
// oxlint-disable-next-line max-params -- which one among which, what changes and how
async function changeNamed(
	present: readonly Named[],
	id: string,
	changes: Readonly<UpdateFieldRequest>,
	changing: Changing,
): Promise<void> {
	const { index, name } = changes;
	const others = without(present, id);
	if (name !== undefined) {
		requireFreeName(others, name);
		await changing.rename(id, name);
	}
	if (index !== undefined) await changing.order(idsOf(others).toSpliced(index, 0, id));
}

/**
 * Records every amount that goes with its field.
 *
 * @param locked - The project.
 * @param actorId - Who deletes the field.
 * @param fieldId - The amount field.
 */
async function recordAmounts(locked: Locked, actorId: string, fieldId: string): Promise<void> {
	const { projectId, repository, tx } = locked;
	for (const { cents, taskId } of await repository.amounts(fieldId)) {
		// oxlint-disable-next-line no-await-in-loop -- one transaction has one connection
		await appendAudit(tx, {
			action: 'task.amount_changed',
			actorId,
			data: { after: null, before: cents, field: fieldId },
			projectId,
			subject: { id: taskId, type: 'task' },
		});
	}
}

/**
 * The fields of projects and the options of choice fields, for people with `manage`. Every change
 * locks the project first and checks the rights inside, so that two changes at once cannot both act
 * on the same earlier state. What is in a project the person cannot see answers like something
 * unknown.
 */
@Injectable()
export class FieldsService {
	private readonly fields: FieldsRepository;

	public constructor(
		@Inject(DB) db: Db,
		@Inject(ProjectAccess) private readonly access: ProjectAccess,
	) {
		this.fields = createFieldsRepository(db);
	}

	/**
	 * @param principal - Someone with `manage`.
	 * @param projectId - The project, which may be archived.
	 * @returns Its fields in their order. How many tasks have an amount is only for people with
	 *   `amounts.read`.
	 */
	public async list(principal: Principal, projectId: string): Promise<ProjectField[]> {
		await this.access.require(principal, projectId, 'manage');
		const fields = await this.fields.ofProject(projectId);
		const usage = await this.fields.usage(projectId);
		const canReadAmounts = hasAppPermission(principal.roles, 'amounts.read');
		return fields.map(({ id, name, options, type }) => ({
			id,
			name,
			options: options.map((option) => ({ ...option, used: usage.options.get(option.id) ?? 0 })),
			type,
			used: type === 'amount' && !canReadAmounts ? null : (usage.fields.get(id) ?? 0),
		}));
	}

	/**
	 * @param principal - Someone with `manage`.
	 * @param projectId - The project.
	 * @param field - The name and the type of the new field, which goes last.
	 * @returns Its id.
	 * @throws {ApiCodeException} 409 `limit_reached` or `name_taken`.
	 */
	public async create(
		principal: Principal,
		projectId: string,
		field: Readonly<CreateFieldRequest>,
	): Promise<string> {
		return this.change(principal, projectId, async ({ fields, repository }) => {
			const { name, type } = field;
			requireRoom(fields, name, MAX_FIELDS);
			return repository.add({ name, position: fields.length, projectId, type });
		});
	}

	/**
	 * @param principal - Someone with `manage`.
	 * @param fieldId - The field.
	 * @param changes - Its new name and its new place; a place past the end is the end.
	 * @throws {ApiCodeException} 409 `name_taken`.
	 */
	public async update(
		principal: Principal,
		fieldId: string,
		changes: Readonly<UpdateFieldRequest>,
	): Promise<void> {
		await this.changeField(principal, fieldId, async (field, { fields, repository }) => {
			await changeNamed(fields, field.id, changes, repository);
		});
	}

	/**
	 * Deletes a field with its values. Amounts that go with it are recorded in the audit history.
	 *
	 * @param principal - Someone with `manage`, and with `amounts.read` for an amount field.
	 * @param fieldId - The field.
	 * @param confirmed - On how many tasks the person was told that it has a value.
	 * @throws {ApiCodeException} 403 `forbidden` for an amount field without `amounts.read`, whatever
	 *   the number, 409 `usage_changed` when more tasks have a value.
	 */
	public async delete(
		principal: Principal,
		fieldId: string,
		confirmed: number | null,
	): Promise<void> {
		await this.changeField(principal, fieldId, async (field, locked) => {
			const { fields, projectId, repository } = locked;
			const isAmount = field.type === 'amount';
			if (isAmount && !hasAppPermission(principal.roles, 'amounts.read')) {
				throw new ApiCodeException(HttpStatus.FORBIDDEN, 'forbidden');
			}
			const usage = await repository.usage(projectId);
			requireConfirmed(usage.fields.get(field.id) ?? 0, confirmed);
			if (isAmount) await recordAmounts(locked, principal.userId, field.id);
			await repository.remove(field.id);
			await repository.order(idsOf(without(fields, field.id)));
		});
	}

	/**
	 * @param principal - Someone with `manage`.
	 * @param fieldId - A choice field.
	 * @param name - The name of the new option, which goes last.
	 * @returns Its id.
	 * @throws {ApiCodeException} 400 `invalid_request` for a field of another type, 409
	 *   `limit_reached` or `name_taken`.
	 */
	public async createOption(principal: Principal, fieldId: string, name: string): Promise<string> {
		return this.changeField(principal, fieldId, async ({ id, options, type }, { repository }) => {
			if (type !== 'choice') {
				throw new ApiCodeException(HttpStatus.BAD_REQUEST, 'invalid_request');
			}
			requireRoom(options, name, MAX_OPTIONS);
			return repository.addOption({ fieldId: id, name, position: options.length });
		});
	}

	/**
	 * @param principal - Someone with `manage`.
	 * @param optionId - The option.
	 * @param changes - Its new name and its new place; a place past the end is the end.
	 * @throws {ApiCodeException} 409 `name_taken`.
	 */
	public async updateOption(
		principal: Principal,
		optionId: string,
		changes: Readonly<UpdateFieldRequest>,
	): Promise<void> {
		await this.changeOption(principal, optionId, async (options, { repository }) => {
			await changeNamed(options, optionId, changes, {
				order: repository.orderOptions,
				rename: repository.renameOption,
			});
		});
	}

	/**
	 * Deletes an option and empties the field on the tasks that chose it.
	 *
	 * @param principal - Someone with `manage`.
	 * @param optionId - The option.
	 * @param confirmed - On how many tasks the person was told that it is chosen.
	 * @throws {ApiCodeException} 409 `usage_changed` when more tasks chose it.
	 */
	public async deleteOption(
		principal: Principal,
		optionId: string,
		confirmed: number | null,
	): Promise<void> {
		await this.changeOption(principal, optionId, async (options, { projectId, repository }) => {
			const usage = await repository.usage(projectId);
			requireConfirmed(usage.options.get(optionId) ?? 0, confirmed);
			await repository.removeOption(optionId);
			await repository.orderOptions(idsOf(without(options, optionId)));
		});
	}

	/**
	 * Runs a change of the options of a field, with all of them in their order.
	 *
	 * @param principal - The signed-in person.
	 * @param optionId - One of the options.
	 * @param change - The change.
	 */
	private async changeOption(
		principal: Principal,
		optionId: string,
		change: (options: readonly OptionRecord[], locked: Locked) => Promise<void>,
	): Promise<void> {
		const projectId = required(await this.fields.optionProject(optionId));
		await this.change(principal, projectId, async (locked) => {
			const field = locked.fields.find(({ options }) => idsOf(options).includes(optionId));
			await change(required(field).options, locked);
		});
	}

	/**
	 * Runs a change of a field.
	 *
	 * @param principal - The signed-in person.
	 * @param fieldId - The field.
	 * @param change - The change.
	 * @returns What the change returns.
	 */
	private async changeField<T>(
		principal: Principal,
		fieldId: string,
		change: (field: FieldRecord, locked: Locked) => Promise<T>,
	): Promise<T> {
		const projectId = required(await this.fields.fieldProject(fieldId));
		return this.change(principal, projectId, async (locked) => {
			const field = locked.fields.find(({ id }) => id === fieldId);
			return change(required(field), locked);
		});
	}

	/**
	 * Runs a change of the fields of an active project by someone with `manage`.
	 *
	 * @param principal - The signed-in person.
	 * @param projectId - The project.
	 * @param change - The change, with the fields as they are under the lock: another change may have
	 *   deleted one meanwhile.
	 * @returns What the change returns.
	 */
	private async change<T>(
		principal: Principal,
		projectId: string,
		change: (locked: Locked) => Promise<T>,
	): Promise<T> {
		return this.fields.transaction(async (repository, tx) => {
			await createProjectsRepository(tx).lock(projectId);
			await this.access.require(principal, projectId, 'manage', { tx, write: true });
			const fields = await repository.ofProject(projectId);
			return change({ fields, projectId, repository, tx });
		});
	}
}
