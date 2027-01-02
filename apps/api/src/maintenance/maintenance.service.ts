/* oxlint-disable typescript/prefer-readonly-parameter-types -- the note of an entry is a document of mutable arrays */
import { isDeepStrictEqual } from 'node:util';

import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
	type CreateMaintenanceRequest,
	type ListedMaintenance,
	type MaintenanceDetail,
	type MaintenanceInput,
	type MaintenancePeopleResponse,
	type ResumeMaintenanceRequest,
	type UpdateMaintenanceRequest,
	addDays,
	isWeekly,
	weekStartOf,
} from '@wegweiser/shared';

import { ApiCodeException } from '#/common/api-error';
import { BY_NAME } from '#/common/by-name';
import { CLOCK, type Clock } from '#/common/clock';
import { DB, type Db } from '#/db/client';
import {
	type EntryRecord,
	type MaintenanceRepository,
	type ResponsibleRecord,
	createMaintenanceRepository,
} from '#/db/maintenance-repository';
import { createMaintenanceWeeksRepository } from '#/db/maintenance-weeks-repository';
import { createProvidersRepository } from '#/db/providers-repository';
import {
	type EntryChange,
	changeEntry,
	changedMeanwhile,
	closeDate,
} from '#/maintenance/maintenance-change';
import { MaintenanceDetails } from '#/maintenance/maintenance-details';
import { intervalOf, listMaintenance, noteOf } from '#/maintenance/maintenance-views';
import { berlinDate } from '#/notifications/berlin-time';

/** In days from today. */
const YESTERDAY = -1;
const DAYS_PER_WEEK = 7;
/** The index of the last of a list. */
const LAST = -1;

type Fields = Readonly<MaintenanceInput>;

/**
 * @param fields - An entry as a person saves it.
 * @returns Its columns.
 */
function columnsOf(
	fields: Fields,
): Omit<EntryRecord, 'createdAt' | 'createdBy' | 'endedAt' | 'id' | 'revision' | 'rhythmStart'> {
	const { announceDays, interval, kind, name, note, performer, place } = fields;
	return {
		announceDays,
		intervalCount: interval.unit === 'once' ? null : interval.count,
		intervalUnit: interval.unit,
		kind,
		name,
		noteDoc: note,
		performer,
		place,
		providerId: fields.providerId,
		reportExpected: fields.reportExpected,
	};
}

/**
 * @param entry - An entry, as stored.
 * @param responsibleIds - Who is responsible, as the answers show it.
 * @returns It as a person would save it without a change.
 */
function fieldsOf(entry: EntryRecord, responsibleIds: readonly string[]): MaintenanceInput {
	return {
		announceDays: entry.announceDays,
		interval: intervalOf(entry),
		kind: entry.kind,
		name: entry.name,
		note: noteOf(entry),
		performer: entry.performer,
		place: entry.place,
		providerId: entry.providerId,
		reportExpected: entry.reportExpected,
		responsibleIds: [...responsibleIds],
	};
}

/**
 * @param before - An entry.
 * @param after - Its new state.
 * @returns The names of the fields that differ; the order of the people does not count.
 */
function changedFields(before: Fields, after: Fields): string[] {
	const comparable = (fields: Fields): Map<string, unknown> =>
		new Map(Object.entries({ ...fields, responsibleIds: fields.responsibleIds.toSorted() }));
	const old = comparable(before);
	return [...comparable(after)].flatMap(([name, value]) =>
		isDeepStrictEqual(value, old.get(name)) ? [] : [name],
	);
}

/**
 * @param tx - The transaction, after the lock of the entry.
 * @param entryId - A weekly entry that has ended.
 * @param due - A day in the week from which a person wants it checked again.
 * @returns The first week of its new period: that one, or the first after the weeks it had.
 */
async function resumedWeek(tx: Db, entryId: string, due: string): Promise<string> {
	const logs = await createMaintenanceWeeksRepository(tx).logsOf([entryId]);
	const after = (logs.get(entryId)?.periods ?? []).flatMap(({ to }) =>
		to === null ? [] : [addDays(to, DAYS_PER_WEEK)],
	);
	const first = weekStartOf(due);
	// Days as `yyyy-MM-dd` sort as text.
	return [first, ...after].toSorted((a, b) => a.localeCompare(b)).at(LAST) ?? first;
}

/**
 * @param repository - The repository of the transaction.
 * @param entry - An entry.
 * @returns It as a person would save it without a change.
 */
async function storedFields(
	repository: MaintenanceRepository,
	entry: EntryRecord,
): Promise<MaintenanceInput> {
	const responsible = await repository.responsible([entry.id]);
	return fieldsOf(
		entry,
		responsible.map(({ person }: ResponsibleRecord) => person.id),
	);
}

/**
 * @param entry - An entry.
 * @param after - Its new state.
 * @throws {ApiCodeException} 409 `maintenance_rhythm_fixed` when it would become weekly, or no
 *   longer be.
 */
function requireSameKind(entry: EntryRecord, after: Fields): void {
	if (isWeekly(intervalOf(entry)) === isWeekly(after.interval)) return;
	throw new ApiCodeException(HttpStatus.CONFLICT, 'maintenance_rhythm_fixed');
}

/** What an entry has already: it may stay, even when it could not be chosen any more. */
type Chosen = Pick<Fields, 'providerId' | 'responsibleIds'>;
const NOTHING_CHOSEN: Chosen = { providerId: null, responsibleIds: [] };

/**
 * Checks what is newly chosen, and keeps a new provider from being archived or deleted meanwhile.
 *
 * @param repository - The repository of the transaction.
 * @param tx - The transaction, after the lock of the entry.
 * @param choice - The chosen provider and people.
 * @param choice.after - Those of the new state.
 * @param choice.before - Those the entry has.
 * @throws {ApiCodeException} 409 `not_assignable` for a provider that is archived or gone, and for a
 *   person who is not active or has not the role Beirat.
 */
async function requireAssignable(
	repository: MaintenanceRepository,
	tx: Db,
	{ after, before }: { readonly after: Chosen; readonly before: Chosen },
): Promise<void> {
	const refused = new ApiCodeException(HttpStatus.CONFLICT, 'not_assignable');
	const added = after.responsibleIds.filter((id) => !before.responsibleIds.includes(id));
	if (added.length > 0) {
		const people = await repository.people();
		const active = new Set(people.map(({ id }) => id));
		if (added.some((id) => !active.has(id))) throw refused;
	}
	const { providerId } = after;
	if (providerId === null || providerId === before.providerId) return;
	if (!(await createProvidersRepository(tx).lockForChoice(providerId))) throw refused;
}

/**
 * The entries of the maintenance. The routes check `maintenance.manage`. Every change names the
 * revision it is based on and goes through `changeEntry`.
 */
@Injectable()
export class MaintenanceService {
	// oxlint-disable-next-line max-params -- Nest injects them, nobody calls it
	public constructor(
		@Inject(DB) private readonly db: Db,
		@Inject(CLOCK) private readonly clock: Clock,
		@Inject(MaintenanceDetails) private readonly details: MaintenanceDetails,
	) {}

	/** @returns Every entry, ended ones too, as `listMaintenance`. */
	public async list(): Promise<ListedMaintenance[]> {
		return listMaintenance(this.db);
	}

	/** @returns Who can be made responsible, by name in German order. */
	public async people(): Promise<MaintenancePeopleResponse['people']> {
		const people = await createMaintenanceRepository(this.db).people();
		return people
			.map(({ id, name }) => ({ id, name: name ?? '' }))
			.toSorted((a: Readonly<{ name: string }>, b: Readonly<{ name: string }>) =>
				BY_NAME.compare(a.name, b.name),
			);
	}

	/**
	 * @param entryId - The entry.
	 * @returns It with all its dates and its history.
	 * @throws {ApiCodeException} 404 `not_found`.
	 */
	public async detail(entryId: string): Promise<MaintenanceDetail> {
		return this.details.require(this.db, entryId);
	}

	/**
	 * Creates an entry with its first date, which starts the rhythm. A weekly one has no dates: it is
	 * checked from the week of that day on.
	 *
	 * @param actorId - Who creates it.
	 * @param request - The entry.
	 * @returns The new entry's id.
	 * @throws {ApiCodeException} 409 `not_assignable`.
	 */
	public async create(actorId: string, request: CreateMaintenanceRequest): Promise<string> {
		const { due, interval } = request;
		const weekly = isWeekly(interval);
		const now = this.clock.now();
		return createMaintenanceRepository(this.db).transaction(async (repository, tx) => {
			await requireAssignable(repository, tx, { after: request, before: NOTHING_CHOSEN });
			const entryId = await repository.create({
				...columnsOf(request),
				createdAt: now,
				createdBy: actorId,
				rhythmStart: weekly ? weekStartOf(due) : due,
			});
			await repository.replaceResponsible(entryId, request.responsibleIds);
			await (weekly
				? createMaintenanceWeeksRepository(tx).openPeriod(entryId, weekStartOf(due))
				: repository.addDates([{ due, entryId, originalDue: due, state: 'open' }]));
			await repository.recordEvent({ actorId, entryId, kind: 'created', occurredAt: now });
			return entryId;
		});
	}

	/**
	 * Replaces the fields of an entry. A new interval starts the rhythm anew at the open date. An entry
	 * stays weekly, or not: its log would not fit the other kind.
	 *
	 * @param actorId - Who changes it.
	 * @param entryId - The entry.
	 * @param request - Its new state and the revision it is based on.
	 * @returns The entry after the change.
	 * @throws {ApiCodeException} 404 `not_found`, 409 `maintenance_changed`, 409 `not_assignable`,
	 *   409 `maintenance_rhythm_fixed`.
	 */
	public async update(
		actorId: string,
		entryId: string,
		request: UpdateMaintenanceRequest,
	): Promise<MaintenanceDetail> {
		const { revision, ...after } = request;
		return changeEntry(this.db, { entryId, revision }, async ({ entry, repository, tx }) => {
			requireSameKind(entry, after);
			const before = await storedFields(repository, entry);
			await requireAssignable(repository, tx, { after, before });
			const fields = changedFields(before, after);
			const open = fields.includes('interval') ? await repository.openDate(entryId) : null;
			await repository.update(entryId, {
				...columnsOf(after),
				rhythmStart: open?.due ?? entry.rhythmStart,
			});
			await repository.replaceResponsible(entryId, after.responsibleIds);
			if (fields.length > 0) {
				await repository.recordEvent({
					actorId,
					data: { fields },
					entryId,
					kind: 'updated',
					occurredAt: this.clock.now(),
				});
			}
			return this.details.require(tx, entryId);
		});
	}

	/**
	 * Ends an entry. An open date whose original day has passed is logged as not done, also when it was
	 * moved, with those skipped before today; any other is removed. The weeks of a weekly entry end with
	 * the one before the running one. An entry that has ended already keeps its end.
	 *
	 * @param actorId - Who ends it.
	 * @param entryId - The entry.
	 * @param revision - The revision the change is based on.
	 * @returns The entry after the change.
	 * @throws {ApiCodeException} 404 `not_found`, 409 `maintenance_changed`.
	 */
	public async end(actorId: string, entryId: string, revision: number): Promise<MaintenanceDetail> {
		return changeEntry(this.db, { entryId, revision }, async (change) => {
			const { entry, repository, tx } = change;
			if (entry.endedAt === null) {
				const now = this.clock.now();
				if (isWeekly(intervalOf(entry))) {
					const running = weekStartOf(berlinDate(now));
					await createMaintenanceWeeksRepository(tx).closePeriod(entryId, running);
				} else {
					await this.endOpenDate(change, actorId, now);
				}
				await repository.update(entryId, { endedAt: now });
				await repository.recordEvent({ actorId, entryId, kind: 'ended', occurredAt: now });
			}
			return this.details.require(tx, entryId);
		});
	}

	/**
	 * Takes an ended entry into use again. Its new date starts the rhythm anew. A weekly one is checked
	 * again from the week of that day, but never in a week it had already.
	 *
	 * @param actorId - Who resumes it.
	 * @param entryId - The entry.
	 * @param request - The new date and the revision the change is based on.
	 * @returns The entry after the change.
	 * @throws {ApiCodeException} 404 `not_found`, 409 `maintenance_changed`, also for an entry that is
	 *   in use: it has an open date.
	 */
	public async resume(
		actorId: string,
		entryId: string,
		request: ResumeMaintenanceRequest,
	): Promise<MaintenanceDetail> {
		const { due, revision } = request;
		return changeEntry(this.db, { entryId, revision }, async ({ entry, repository, tx }) => {
			if (entry.endedAt === null) throw changedMeanwhile();
			if (isWeekly(intervalOf(entry))) {
				const from = await resumedWeek(tx, entryId, due);
				await createMaintenanceWeeksRepository(tx).openPeriod(entryId, from);
				await repository.update(entryId, { endedAt: null, rhythmStart: from });
			} else {
				await repository.update(entryId, { endedAt: null, rhythmStart: due });
				await repository.addDates([{ due, entryId, originalDue: due, state: 'open' }]);
			}
			await repository.recordEvent({
				actorId,
				entryId,
				kind: 'resumed',
				occurredAt: this.clock.now(),
			});
			return this.details.require(tx, entryId);
		});
	}

	/**
	 * Deletes an entry that has no log, with everything of it.
	 *
	 * @param entryId - The entry.
	 * @param revision - The revision the change is based on.
	 * @throws {ApiCodeException} 404 `not_found`, 409 `maintenance_changed`, 409 `maintenance_logged`
	 *   once it has a closed date or a marked week: then it can only be ended.
	 */
	public async remove(entryId: string, revision: number): Promise<void> {
		await changeEntry(this.db, { entryId, revision }, async ({ repository, tx }) => {
			const isLogged =
				(await repository.hasClosedDate(entryId)) ||
				(await createMaintenanceWeeksRepository(tx).hasMarks(entryId));
			if (isLogged) {
				throw new ApiCodeException(HttpStatus.CONFLICT, 'maintenance_logged');
			}
			await repository.remove(entryId);
		});
	}

	/**
	 * @param change - The change that ends an entry in use.
	 * @param actorId - Who ends it.
	 * @param now - The time.
	 */
	private async endOpenDate(
		change: EntryChange,
		actorId: string,
		now: Readonly<Date>,
	): Promise<void> {
		const { entry, repository } = change;
		const date = await repository.openDate(entry.id);
		if (date === null) return;
		const today = berlinDate(now);
		if (date.originalDue >= today) {
			await repository.removeDate(date.id);
			return;
		}
		const outcome = { state: 'not_done' } as const;
		// A date that falls on today is not overdue yet.
		await closeDate(change, { actorId, closedOn: addDays(today, YESTERDAY), date, now, outcome });
	}
}
