/* oxlint-disable typescript/prefer-readonly-parameter-types -- the requests hold mutable lists of weeks */
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
	type ConfirmWeeksRequest,
	type DropWeeksRequest,
	type MaintenanceDetail,
	type MaintenanceEventKind,
	type ResetWeeksRequest,
	type WeeklyLog,
	weekStatus,
} from '@wegweiser/shared';

import { CLOCK, type Clock } from '#/common/clock';
import { DB, type Db } from '#/db/client';
import { createMaintenanceFilesRepository } from '#/db/maintenance-files-repository';
import { createMaintenanceWeeksRepository } from '#/db/maintenance-weeks-repository';
import {
	type EntryChange,
	changeEntry,
	dateClosed,
	invalidRequest,
} from '#/maintenance/maintenance-change';
import { MaintenanceDetails } from '#/maintenance/maintenance-details';
import { berlinDate } from '#/notifications/berlin-time';
import { removeFiles } from '#/storage/attachment-files';
import { FILE_STORAGE, type FileStorage } from '#/storage/file-storage';

const NO_WEEKS: WeeklyLog = { marks: [], periods: [] };

/** What happens to weeks of an entry. */
interface WeeksEvent {
	readonly actorId: string;
	readonly kind: Extract<MaintenanceEventKind, `weeks_${string}`>;
	readonly now: Readonly<Date>;
	readonly weeks: readonly string[];
}

/**
 * @param change - The change of an entry.
 * @param change.entry - The entry.
 * @param change.tx - The transaction.
 * @returns Its weeks under the lock; none for an entry with single dates.
 */
async function logOf({ entry, tx }: EntryChange): Promise<WeeklyLog> {
	const logs = await createMaintenanceWeeksRepository(tx).logsOf([entry.id]);
	return logs.get(entry.id) ?? NO_WEEKS;
}

/**
 * @param change - The change that marks weeks.
 * @param weeks - Their Mondays.
 * @param now - The time.
 * @throws {ApiCodeException} 400 `invalid_request` for a week to come, and for one in which the entry
 *   is not checked, so for every week of an entry with single dates; 409 `maintenance_date_closed`
 *   for one that is confirmed or dropped already.
 */
// oxlint-disable-next-line max-params -- where, which weeks and when
async function requireUnmarked(
	change: EntryChange,
	weeks: readonly string[],
	now: Readonly<Date>,
): Promise<void> {
	const log = await logOf(change);
	const today = berlinDate(now);
	const statuses = new Set(weeks.map((week) => weekStatus(week, log, today)));
	if (statuses.has('ahead') || statuses.has('inactive')) throw invalidRequest();
	if (statuses.has('confirmed') || statuses.has('dropped')) throw dateClosed();
}

/**
 * @param change - The change of the entry.
 * @param change.entry - The entry.
 * @param change.repository - The repository of the transaction.
 * @param event - What happened to which weeks.
 */
async function record({ entry, repository }: EntryChange, event: WeeksEvent): Promise<void> {
	const { actorId, kind, now, weeks } = event;
	await repository.recordEvent({
		actorId,
		// Days as `yyyy-MM-dd` sort as text.
		data: { weeks: weeks.toSorted((a, b) => a.localeCompare(b)) },
		entryId: entry.id,
		kind,
		occurredAt: now,
	});
}

/**
 * The weeks of the weekly entries: confirming and dropping them, and taking that back. The routes check
 * `maintenance.manage`. Every change goes through `changeEntry` and answers the entry after it. All of
 * them refuse with 404 `not_found` and 409 `maintenance_changed` for another revision. A change is
 * made for all its weeks or for none.
 */
@Injectable()
export class MaintenanceWeeksService {
	private readonly logger = new Logger(MaintenanceWeeksService.name);

	// oxlint-disable-next-line max-params -- Nest injects them, nobody calls it
	public constructor(
		@Inject(DB) private readonly db: Db,
		@Inject(CLOCK) private readonly clock: Clock,
		@Inject(MaintenanceDetails) private readonly details: MaintenanceDetails,
		@Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
	) {}

	/**
	 * Confirms weeks in one step. They share a confirmation, which takes their files.
	 *
	 * @param actorId - Who confirms them.
	 * @param entryId - The entry, which may have ended.
	 * @param request - The weeks with their results, and the revision.
	 * @returns The entry after the change, with the id of the confirmation.
	 * @throws {ApiCodeException} 400 and 409 as `requireUnmarked`.
	 */
	public async confirm(
		actorId: string,
		entryId: string,
		request: Readonly<ConfirmWeeksRequest>,
	): Promise<MaintenanceDetail> {
		const { revision, weeks: confirmed } = request;
		const now = this.clock.now();
		const weeks = confirmed.map(({ week }: Readonly<{ week: string }>) => week);
		return changeEntry(this.db, { entryId, revision }, async (change) => {
			await requireUnmarked(change, weeks, now);
			const repository = createMaintenanceWeeksRepository(change.tx);
			const confirmationId = await repository.addConfirmation({
				createdAt: now,
				createdBy: actorId,
				entryId,
			});
			await repository.addMarks(
				confirmed.map(({ note, result, week }: Readonly<ConfirmWeeksRequest['weeks'][number]>) => ({
					confirmationId,
					entryId,
					markedAt: now,
					markedBy: actorId,
					note,
					result,
					state: 'confirmed',
					week,
				})),
			);
			await record(change, { actorId, kind: 'weeks_confirmed', now, weeks });
			return { ...(await this.details.require(change.tx, entryId)), confirmationId };
		});
	}

	/**
	 * Marks weeks as dropped.
	 *
	 * @param actorId - Who drops them.
	 * @param entryId - The entry, which may have ended.
	 * @param request - The weeks, the reason and the revision.
	 * @returns The entry after the change.
	 * @throws {ApiCodeException} 400 and 409 as `requireUnmarked`.
	 */
	public async drop(
		actorId: string,
		entryId: string,
		request: Readonly<DropWeeksRequest>,
	): Promise<MaintenanceDetail> {
		const { reason, revision, weeks } = request;
		const now = this.clock.now();
		return changeEntry(this.db, { entryId, revision }, async (change) => {
			await requireUnmarked(change, weeks, now);
			await createMaintenanceWeeksRepository(change.tx).addMarks(
				weeks.map((week) => ({
					entryId,
					markedAt: now,
					markedBy: actorId,
					reason,
					state: 'dropped',
					week,
				})),
			);
			await record(change, { actorId, kind: 'weeks_dropped', now, weeks });
			return this.details.require(change.tx, entryId);
		});
	}

	/**
	 * Takes confirmed and dropped weeks back, with their notes and reasons. A confirmation goes with its
	 * last week, and its files with it.
	 *
	 * @param actorId - Who takes them back.
	 * @param entryId - The entry, which may have ended.
	 * @param request - The weeks and the revision.
	 * @returns The entry after the change.
	 * @throws {ApiCodeException} 400 `invalid_request` for a week that is neither confirmed nor dropped.
	 */
	public async reset(
		actorId: string,
		entryId: string,
		request: Readonly<ResetWeeksRequest>,
	): Promise<MaintenanceDetail> {
		const { revision, weeks } = request;
		const now = this.clock.now();
		const { detail, fileKeys } = await changeEntry(
			this.db,
			{ entryId, revision },
			async (change) => {
				const keys = await this.removeMarks(change, weeks);
				await record(change, { actorId, kind: 'weeks_reset', now, weeks });
				return { detail: await this.details.require(change.tx, entryId), fileKeys: keys };
			},
		);
		await removeFiles(this.storage, fileKeys, this.logger);
		return detail;
	}

	/**
	 * @param change - The change that takes weeks back.
	 * @param weeks - Their Mondays.
	 * @returns The storage keys of the files of the confirmations that are gone, whose rows are gone too.
	 */
	private async removeMarks(change: EntryChange, weeks: readonly string[]): Promise<string[]> {
		const { entry, tx } = change;
		const { marks } = await logOf(change);
		const marked = new Set(marks.map(({ week }: Readonly<{ week: string }>) => week));
		if (weeks.some((week) => !marked.has(week))) throw invalidRequest();
		const repository = createMaintenanceWeeksRepository(tx);
		await repository.removeMarks(entry.id, weeks);
		const empty = await repository.emptyConfirmations(entry.id);
		// Before their confirmations, which would take the rows along without naming the files.
		const fileKeys = await createMaintenanceFilesRepository(tx).removeOfConfirmations(empty);
		await repository.removeConfirmations(empty);
		return fileKeys;
	}
}
