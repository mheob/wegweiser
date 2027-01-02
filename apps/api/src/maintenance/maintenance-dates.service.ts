import { isDeepStrictEqual } from 'node:util';

import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
	type DoneMaintenanceRequest,
	type DropMaintenanceRequest,
	type Execution,
	type MaintenanceAnnouncedRequest,
	type MaintenanceAppointmentRequest,
	type MaintenanceDate,
	type MaintenanceDetail,
	type MaintenanceDueRequest,
	type MaintenanceEventKind,
	type MaintenanceOutageRequest,
	type MaintenanceReportRequest,
	type PastMaintenanceRequest,
	type RecordMaintenanceRequest,
	countedDue,
	isWeekly,
	outageStart,
} from '@wegweiser/shared';

import { ApiCodeException } from '#/common/api-error';
import { CLOCK, type Clock } from '#/common/clock';
import { DB, type Db } from '#/db/client';
import { createMaintenanceFilesRepository } from '#/db/maintenance-files-repository';
import type { DateChanges, DateRecord } from '#/db/maintenance-repository';
import {
	type DateChange,
	type Outcome,
	changeDate,
	changeEntry,
	closeDate,
	requireState,
} from '#/maintenance/maintenance-change';
import { MaintenanceDetails } from '#/maintenance/maintenance-details';
import { reversibleClosing } from '#/maintenance/maintenance-reversal';
import { intervalOf, toDate } from '#/maintenance/maintenance-views';
import { berlinDate } from '#/notifications/berlin-time';
import { removeFiles } from '#/storage/attachment-files';
import { FILE_STORAGE, type FileStorage } from '#/storage/file-storage';

type State = DateRecord['state'];

/** The columns that closing a date fills, empty again. */
const NOTHING_RECORDED = {
	closedAt: null,
	closedBy: null,
	doneOn: null,
	dropReason: null,
	note: null,
	participants: null,
	reportSeenAt: null,
	reportSeenBy: null,
	result: null,
} satisfies DateChanges;

/** The fields of a record that an answer holds as they were sent. */
const RECORD_FIELDS = ['doneOn', 'note', 'participants', 'result'] as const;
type DoneRecord = Readonly<Pick<MaintenanceDate, 'reportSeenAt' | (typeof RECORD_FIELDS)[number]>>;

/** @returns The refusal of a day that fits neither the date nor the clock. */
function invalidRequest(): ApiCodeException {
	return new ApiCodeException(HttpStatus.BAD_REQUEST, 'invalid_request');
}

/**
 * @param change - The change that closes a date.
 * @param change.date - The date.
 * @param change.entry - Its entry.
 * @param closedOn - The day it was done or dropped.
 * @param next - The next due date a person confirmed.
 * @throws {ApiCodeException} 400 `invalid_request` unless it comes after the due date and the
 *   closing, and so after every skipped date, or is missing exactly for `once`.
 */
function requireNext(
	{ date, entry }: Pick<DateChange, 'date' | 'entry'>,
	closedOn: string,
	next: string | null,
): void {
	const isValid =
		entry.intervalUnit === 'once'
			? next === null
			: next !== null && next > closedOn && next > countedDue(entry.rhythmStart, date);
	if (!isValid) throw invalidRequest();
}

/** Who records something, and when. */
interface Recorder {
	readonly actorId: string;
	readonly now: Readonly<Date>;
}

/**
 * @param day - When something happened.
 * @param now - The time.
 * @throws {ApiCodeException} 400 `invalid_request` for a day after today in Berlin.
 */
function requirePast(day: string, now: Readonly<Date>): void {
	if (day > berlinDate(now)) throw invalidRequest();
}

/**
 * @param isSeen - Whether the report was seen.
 * @param recorder - Who says so, and when.
 * @param recorder.actorId - The person.
 * @param recorder.now - The time.
 * @param current - The date as it is, if there is one.
 * @returns The columns of the report: the first time stays while it is seen.
 */
function reportOf(
	isSeen: boolean,
	{ actorId, now }: Recorder,
	current?: DateRecord,
): Pick<DateRecord, 'reportSeenAt' | 'reportSeenBy'> {
	if (!isSeen) return { reportSeenAt: null, reportSeenBy: null };
	const { reportSeenAt = null, reportSeenBy = null } = current ?? {};
	return reportSeenAt === null
		? { reportSeenAt: now, reportSeenBy: actorId }
		: { reportSeenAt, reportSeenBy };
}

/**
 * @param execution - What a person entered.
 * @param recorder - Who records it, and when.
 * @param current - The date as it is, when its record is corrected.
 * @returns The columns of the record.
 * @throws {ApiCodeException} 400 `invalid_request` for a day in the future.
 */
function recordOf(
	execution: Readonly<Execution>,
	recorder: Recorder,
	current?: DateRecord,
): Omit<Extract<Outcome, { state: 'done' }>, 'state'> {
	const { doneOn, note, participants, reportSeen, result } = execution;
	requirePast(doneOn, recorder.now);
	return { doneOn, note, participants, result, ...reportOf(reportSeen, recorder, current) };
}

/**
 * @param before - A date.
 * @param after - It after its record was corrected.
 * @returns The names of the fields that differ.
 */
function correctedFields(before: DoneRecord, after: DoneRecord): string[] {
	const fields: string[] = RECORD_FIELDS.filter((field) => before[field] !== after[field]);
	const wasSeen = before.reportSeenAt !== null;
	return wasSeen === (after.reportSeenAt !== null) ? fields : [...fields, 'reportSeen'];
}

/**
 * The tick of an announcement belongs to one day: when the start of the outage moves to another, or
 * is gone, the tick goes.
 *
 * @param date - A date.
 * @param requested - The new values a person asked for.
 * @returns What is written, and whether that removes the tick.
 */
function withTick(
	date: DateRecord,
	requested: DateChanges,
): { changes: DateChanges; isReset: boolean } {
	const startBefore = outageStart(toDate(date));
	const startAfter = outageStart(toDate({ ...date, ...requested }));
	const isReset = date.announcedOn !== null && startAfter !== startBefore;
	return { changes: isReset ? { ...requested, announcedOn: null } : requested, isReset };
}

/**
 * @param change - The change that takes the closing of a date back.
 * @param change.date - The date.
 * @param change.entry - Its entry.
 * @param change.repository - The repository of the transaction.
 * @returns The start of the rhythm with this date open again.
 * @throws {ApiCodeException} 409 `maintenance_date_closed` for a date that is neither done nor
 *   dropped, 409 `maintenance_not_reversible` as `reversibleClosing`.
 */
async function requireReversible({ date, entry, repository }: DateChange): Promise<string> {
	requireState(date, ['done', 'dropped']);
	const dates = await repository.dates(entry.id);
	const closing = reversibleClosing(entry, dates, await repository.events(entry.id));
	if (closing?.dateId !== date.id) {
		throw new ApiCodeException(HttpStatus.CONFLICT, 'maintenance_not_reversible');
	}
	return closing.rhythmStart;
}

/** Which date is changed, by whom, and the revision the change is based on. */
interface Target {
	readonly actorId: string;
	readonly dateId: string;
	readonly revision: number;
}

/** A change of a date that leaves its state alone. */
interface Edit {
	readonly kind: MaintenanceEventKind;
	readonly states: readonly State[];
	/**
	 * @param date - The date, under the lock.
	 * @returns The new values of its columns.
	 */
	readonly changesOf: (date: DateRecord) => DateChanges;
}

/** How a person closes the open date. */
interface Closing {
	readonly closedOn: string;
	readonly next: string | null;
	readonly now: Readonly<Date>;
	readonly outcome: Exclude<Outcome, { state: 'not_done' }>;
}

/**
 * The due dates of the entries: planning the open one, closing it, and correcting the log. The
 * routes check `maintenance.manage`. Every change goes through `changeEntry` and answers the entry
 * after it. All of them refuse with 404 `not_found`, 409 `maintenance_changed` for another revision
 * and 409 `maintenance_date_closed` for a date in another state.
 */
@Injectable()
export class MaintenanceDatesService {
	private readonly logger = new Logger(MaintenanceDatesService.name);

	// oxlint-disable-next-line max-params -- Nest injects them, nobody calls it
	public constructor(
		@Inject(DB) private readonly db: Db,
		@Inject(CLOCK) private readonly clock: Clock,
		@Inject(MaintenanceDetails) private readonly details: MaintenanceDetails,
		@Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
	) {}

	/**
	 * Moves the due date of an open date. The original one and the rhythm stay.
	 *
	 * @param actorId - Who moves it.
	 * @param dateId - The date.
	 * @param request - The new day and the revision.
	 * @returns The entry after the change.
	 */
	public async moveDue(
		actorId: string,
		dateId: string,
		request: Readonly<MaintenanceDueRequest>,
	): Promise<MaintenanceDetail> {
		const { due, revision } = request;
		return this.edit(
			{ actorId, dateId, revision },
			{
				changesOf: () => ({ due }),
				kind: 'due',
				states: ['open'],
			},
		);
	}

	/**
	 * Sets the appointment of an open date, or takes it away.
	 *
	 * @param actorId - Who sets it.
	 * @param dateId - The date.
	 * @param request - The appointment and the revision.
	 * @returns The entry after the change.
	 */
	public async setAppointment(
		actorId: string,
		dateId: string,
		request: Readonly<MaintenanceAppointmentRequest>,
	): Promise<MaintenanceDetail> {
		const { appointment, revision } = request;
		const changes = {
			appointmentDate: appointment?.date ?? null,
			appointmentTime: appointment?.time ?? null,
		};
		return this.edit(
			{ actorId, dateId, revision },
			{
				changesOf: () => changes,
				kind: 'appointment',
				states: ['open'],
			},
		);
	}

	/**
	 * Sets the outage of a date that is open or done, or takes it away.
	 *
	 * @param actorId - Who sets it.
	 * @param dateId - The date.
	 * @param request - The outage and the revision.
	 * @returns The entry after the change.
	 */
	public async setOutage(
		actorId: string,
		dateId: string,
		request: Readonly<MaintenanceOutageRequest>,
	): Promise<MaintenanceDetail> {
		const { outage, revision } = request;
		const changes = {
			outageFromDate: outage?.from.date ?? null,
			outageFromTime: outage?.from.time ?? null,
			outageText: outage?.text ?? null,
			outageUntilDate: outage?.until?.date ?? null,
			outageUntilTime: outage?.until?.time ?? null,
		};
		return this.edit(
			{ actorId, dateId, revision },
			{
				changesOf: () => changes,
				kind: 'outage',
				states: ['open', 'done'],
			},
		);
	}

	/**
	 * Ticks off that the outage was announced, or takes the tick away.
	 *
	 * @param actorId - Who ticks it off.
	 * @param dateId - The date.
	 * @param request - The day it was announced and the revision.
	 * @returns The entry after the change.
	 * @throws {ApiCodeException} 400 `invalid_request` for a day in the future, and while there is
	 *   neither an outage nor an appointment.
	 */
	public async setAnnounced(
		actorId: string,
		dateId: string,
		request: Readonly<MaintenanceAnnouncedRequest>,
	): Promise<MaintenanceDetail> {
		const { on, revision } = request;
		if (on !== null) requirePast(on, this.clock.now());
		return this.edit(
			{ actorId, dateId, revision },
			{
				changesOf: (date) => {
					if (on !== null && outageStart(toDate(date)) === null) throw invalidRequest();
					return { announcedOn: on };
				},
				kind: 'announced',
				states: ['open', 'done'],
			},
		);
	}

	/**
	 * Closes the open date as done and opens the next one.
	 *
	 * @param actorId - Who records it.
	 * @param dateId - The date.
	 * @param request - The execution, the next date and the revision.
	 * @returns The entry after the change.
	 * @throws {ApiCodeException} 400 `invalid_request` for a day in the future, and as `requireNext`.
	 */
	public async done(
		actorId: string,
		dateId: string,
		request: Readonly<DoneMaintenanceRequest>,
	): Promise<MaintenanceDetail> {
		const { doneOn: closedOn, next, revision } = request;
		const now = this.clock.now();
		const outcome = { ...recordOf(request, { actorId, now }), state: 'done' } as const;
		return this.close({ actorId, dateId, revision }, { closedOn, next, now, outcome });
	}

	/**
	 * Closes the open date as dropped today and opens the next one.
	 *
	 * @param actorId - Who drops it.
	 * @param dateId - The date.
	 * @param request - The reason, the next date and the revision.
	 * @returns The entry after the change.
	 * @throws {ApiCodeException} 400 `invalid_request` as `requireNext`.
	 */
	public async drop(
		actorId: string,
		dateId: string,
		request: Readonly<DropMaintenanceRequest>,
	): Promise<MaintenanceDetail> {
		const { next, reason, revision } = request;
		const now = this.clock.now();
		const outcome = { dropReason: reason, state: 'dropped' } as const;
		return this.close(
			{ actorId, dateId, revision },
			{ closedOn: berlinDate(now), next, now, outcome },
		);
	}

	/**
	 * Corrects the record of a date that was done. The next date stays.
	 *
	 * @param actorId - Who corrects it.
	 * @param dateId - The date.
	 * @param request - The execution and the revision.
	 * @returns The entry after the change.
	 * @throws {ApiCodeException} 400 `invalid_request` for a day in the future.
	 */
	public async correct(
		actorId: string,
		dateId: string,
		request: Readonly<RecordMaintenanceRequest>,
	): Promise<MaintenanceDetail> {
		const now = this.clock.now();
		return this.edit(
			{ actorId, dateId, revision: request.revision },
			{
				changesOf: (date) => recordOf(request, { actorId, now }, date),
				kind: 'record',
				states: ['done'],
			},
		);
	}

	/**
	 * Notes that someone has seen the report of a date that was done, or takes it back.
	 *
	 * @param actorId - Who has seen it.
	 * @param dateId - The date.
	 * @param request - Whether it was seen, and the revision.
	 * @returns The entry after the change.
	 */
	public async setReport(
		actorId: string,
		dateId: string,
		request: Readonly<MaintenanceReportRequest>,
	): Promise<MaintenanceDetail> {
		const { revision, seen } = request;
		const now = this.clock.now();
		return this.edit(
			{ actorId, dateId, revision },
			{
				changesOf: (date) => reportOf(seen, { actorId, now }, date),
				kind: 'report',
				states: ['done'],
			},
		);
	}

	/**
	 * Takes the latest closing back: the date is open again as it was planned. Its files are gone, and
	 * so are the dates the closing created.
	 *
	 * @param actorId - Who takes it back.
	 * @param dateId - The date.
	 * @param revision - The revision the change is based on.
	 * @returns The entry after the change.
	 * @throws {ApiCodeException} 409 `maintenance_not_reversible` as `reversibleClosing`.
	 */
	public async reopen(
		actorId: string,
		dateId: string,
		revision: number,
	): Promise<MaintenanceDetail> {
		const { detail, fileKeys } = await changeDate(this.db, { dateId, revision }, async (change) => {
			const keys = await this.takeBack(change, actorId);
			return { detail: await this.details.require(change.tx, change.entry.id), fileKeys: keys };
		});
		await removeFiles(this.storage, fileKeys, this.logger);
		return detail;
	}

	/**
	 * Logs an execution from before. The open date and the rhythm stay. A weekly entry has none.
	 *
	 * @param actorId - Who logs it.
	 * @param entryId - The entry, which may have ended.
	 * @param request - The execution, its due date and the revision.
	 * @returns The entry after the change.
	 * @throws {ApiCodeException} 400 `invalid_request` for a day in the future, and for a weekly entry.
	 */
	public async addPast(
		actorId: string,
		entryId: string,
		request: Readonly<PastMaintenanceRequest>,
	): Promise<MaintenanceDetail> {
		const { due = request.doneOn, revision } = request;
		const now = this.clock.now();
		const record = recordOf(request, { actorId, now });
		return changeEntry(this.db, { entryId, revision }, async ({ entry, repository, tx }) => {
			// A weekly entry is logged by its weeks and never gets a date.
			if (isWeekly(intervalOf(entry))) throw invalidRequest();
			const closed = { closedAt: now, closedBy: actorId, state: 'done' } as const;
			const [dateId] = await repository.addDates([
				{ ...record, ...closed, due, entryId, originalDue: due },
			]);
			await repository.recordEvent({
				actorId,
				data: { due },
				dateId,
				entryId,
				kind: 'past',
				occurredAt: now,
			});
			return this.details.require(tx, entryId);
		});
	}

	/**
	 * @param change - The change of the date that was done or dropped.
	 * @param actorId - Who takes its closing back.
	 * @returns The storage keys of its files, whose rows are gone.
	 */
	private async takeBack(change: DateChange, actorId: string): Promise<string[]> {
		const { date, entry, repository, tx } = change;
		const rhythmStart = await requireReversible(change);
		// First: the database takes only one open date.
		await repository.removeCreatedDates(date.id);
		const fileKeys = await createMaintenanceFilesRepository(tx).removeOfDate(date.id);
		await repository.updateDate(date.id, { ...NOTHING_RECORDED, state: 'open' });
		await repository.update(entry.id, { endedAt: null, rhythmStart });
		await repository.recordEvent({
			actorId,
			data: { due: date.due },
			dateId: date.id,
			entryId: entry.id,
			kind: 'reopened',
			occurredAt: this.clock.now(),
		});
		return fileKeys;
	}

	/**
	 * Changes a date as `withTick` and records it, unless everything stays as it is.
	 *
	 * @param target - The date.
	 * @param edit - The change.
	 * @returns The entry after the change.
	 */
	private async edit(target: Target, edit: Edit): Promise<MaintenanceDetail> {
		const { actorId, dateId, revision } = target;
		return changeDate(this.db, { dateId, revision }, async ({ date, entry, repository, tx }) => {
			requireState(date, edit.states);
			const { changes, isReset } = withTick(date, edit.changesOf(date));
			const before = toDate(date);
			const after = toDate({ ...date, ...changes });
			if (!isDeepStrictEqual(before, after)) {
				const { due } = after;
				await repository.updateDate(dateId, changes);
				await repository.recordEvent({
					actorId,
					data: edit.kind === 'record' ? { due, fields: correctedFields(before, after) } : { due },
					dateId,
					entryId: entry.id,
					kind: edit.kind,
					occurredAt: this.clock.now(),
				});
			}
			const detail = await this.details.require(tx, entry.id);
			return isReset ? { ...detail, announcementReset: true } : detail;
		});
	}

	/**
	 * Closes the open date, and opens the next one or ends an entry without repetition.
	 *
	 * @param target - The date.
	 * @param closing - How it ends and what comes next.
	 * @returns The entry after the change.
	 */
	private async close(target: Target, closing: Closing): Promise<MaintenanceDetail> {
		const { actorId, dateId, revision } = target;
		const { closedOn, next, now, outcome } = closing;
		return changeDate(this.db, { dateId, revision }, async (change) => {
			const { date, entry, repository, tx } = change;
			requireState(date, ['open']);
			requireNext(change, closedOn, next);
			const suggestion = await closeDate(change, { actorId, closedOn, date, now, outcome });
			if (next === null) {
				await repository.update(entry.id, { endedAt: now });
			} else {
				await repository.addDates([
					{
						createdByDateId: dateId,
						due: next,
						entryId: entry.id,
						originalDue: next,
						state: 'open',
					},
				]);
				// A day the person chose starts the rhythm anew.
				if (next !== suggestion.next) await repository.update(entry.id, { rhythmStart: next });
			}
			await repository.recordEvent({
				actorId,
				data: { due: date.due, rhythmStart: entry.rhythmStart },
				dateId,
				entryId: entry.id,
				kind: outcome.state,
				occurredAt: now,
			});
			return this.details.require(tx, entry.id);
		});
	}
}
