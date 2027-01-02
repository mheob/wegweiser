/* oxlint-disable typescript/prefer-readonly-parameter-types -- the note of an entry is a document of mutable arrays */
import {
	type Attachment,
	type ListedMaintenance,
	type MaintenanceDate,
	type MaintenanceDetail,
	type MaintenanceEntry,
	type MaintenanceEvent,
	type MaintenanceInterval,
	type Moment,
	type Outage,
	type PersonRef,
	type RichText,
	type WeeklyLog,
	isWeekly,
} from '@wegweiser/shared';

import { toAttachment } from '#/common/attachment-view';
import { BY_NAME, byName } from '#/common/by-name';
import { groupBy } from '#/common/group-by';
import type { Db } from '#/db/client';
import {
	type ListedMaintenanceFile,
	createMaintenanceFilesRepository,
} from '#/db/maintenance-files-repository';
import {
	type DateRecord,
	type EntryRecord,
	type MaintenanceEventRecord,
	type ResponsibleRecord,
	createMaintenanceRepository,
} from '#/db/maintenance-repository';
import { createMaintenanceWeeksRepository } from '#/db/maintenance-weeks-repository';
import { createProvidersRepository } from '#/db/providers-repository';
import { reversibleClosing } from '#/maintenance/maintenance-reversal';

// How the api answers the entries of the maintenance.

/**
 * @param entry - An entry, as stored.
 * @returns How often it comes round.
 */
function intervalOf(
	entry: Pick<EntryRecord, 'intervalCount' | 'intervalUnit'>,
): MaintenanceInterval {
	const { intervalCount: count, intervalUnit: unit } = entry;
	// The table's check: a count exactly for what is repeated.
	return unit === 'once' || count === null ? { unit: 'once' } : { count, unit };
}

/**
 * @param entry - An entry, as stored.
 * @returns Its note.
 */
function noteOf(entry: Pick<EntryRecord, 'noteDoc'>): RichText | null {
	// The column holds only what the schema of the request accepted.
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see above
	return entry.noteDoc as RichText | null;
}

/**
 * @param date - A day, or null for none.
 * @param time - Its time as Postgres answers it, `HH:MM:SS`.
 * @returns Both as people enter them, `HH:MM`.
 */
function momentOf(date: string | null, time: string | null): Moment | null {
	return date === null ? null : { date, time: time?.slice(0, 'HH:MM'.length) ?? null };
}

/**
 * @param record - A date, as stored.
 * @returns When something is out of service, or null.
 */
function outageOf(record: DateRecord): Outage | null {
	const from = momentOf(record.outageFromDate, record.outageFromTime);
	// The table's check: a text exactly with a start.
	if (from === null || record.outageText === null) return null;
	const until = momentOf(record.outageUntilDate, record.outageUntilTime);
	return { from, text: record.outageText, until };
}

/**
 * @param record - A date, as stored.
 * @param files - Its files; only the detail of an entry answers them.
 * @returns It as the api answers it.
 */
function toDate(record: DateRecord, files: readonly Attachment[] = []): MaintenanceDate {
	return {
		announcedOn: record.announcedOn,
		appointment: momentOf(record.appointmentDate, record.appointmentTime),
		doneOn: record.doneOn,
		dropReason: record.dropReason,
		due: record.due,
		files: [...files],
		id: record.id,
		note: record.note,
		originalDue: record.originalDue,
		outage: outageOf(record),
		participants: record.participants,
		reportSeenAt: record.reportSeenAt?.toISOString() ?? null,
		result: record.result,
		state: record.state,
	};
}

/**
 * @param record - An event, as stored.
 * @param files - The files of the entry: a file is named only while it exists.
 * @returns It as the history shows it.
 */
function toEvent(
	record: MaintenanceEventRecord,
	files: readonly ListedMaintenanceFile[],
): MaintenanceEvent {
	const { actor, data, id, kind, occurredAt } = record;
	return {
		actor,
		date: data.due ?? null,
		fields: [...(data.fields ?? [])],
		file:
			data.file === undefined
				? undefined
				: (files.find((file) => file.id === data.file)?.name ?? null),
		id,
		kind,
		occurredAt: occurredAt.toISOString(),
		weeks: data.weeks === undefined ? undefined : [...data.weeks],
	};
}

/**
 * @param db - The database, or a transaction.
 * @param records - Entries, as stored.
 * @returns They as the api answers them, in the same order, with their providers and the responsible
 *   people by name.
 */
async function toEntries(db: Db, records: readonly EntryRecord[]): Promise<MaintenanceEntry[]> {
	const responsible = groupBy(
		await createMaintenanceRepository(db).responsible(records.map(({ id }) => id)),
		({ entryId }: ResponsibleRecord) => entryId,
	);
	const providerIds = records.flatMap(({ providerId }) =>
		providerId === null ? [] : [providerId],
	);
	const providers = await createProvidersRepository(db).names([...new Set(providerIds)]);
	const peopleOf = (entryId: string): PersonRef[] =>
		byName(
			(responsible.get(entryId) ?? []).map(({ person }) => person),
			(person) => person,
		);
	return records.map((record) => ({
		announceDays: record.announceDays,
		endedAt: record.endedAt?.toISOString() ?? null,
		id: record.id,
		interval: intervalOf(record),
		kind: record.kind,
		name: record.name,
		note: noteOf(record),
		performer: record.performer,
		place: record.place,
		provider: providers.find(({ id }) => id === record.providerId) ?? null,
		reportExpected: record.reportExpected,
		responsible: peopleOf(record.id),
		revision: record.revision,
		rhythmStart: record.rhythmStart,
	}));
}

/**
 * @param db - The database, or a transaction.
 * @param entries - Entries as the api answers them.
 * @returns The weeks of each: null unless it is checked every week.
 */
async function weeklyOf(
	db: Db,
	entries: readonly Readonly<Pick<MaintenanceEntry, 'id' | 'interval'>>[],
): Promise<(entryId: string) => WeeklyLog | null> {
	const weekly = entries.filter(({ interval }) => isWeekly(interval));
	const logs = await createMaintenanceWeeksRepository(db).logsOf(weekly.map(({ id }) => id));
	return (entryId) => logs.get(entryId) ?? null;
}

/**
 * @param db - The database.
 * @param entryIds - Only these entries, as far as they exist. Default: all.
 * @returns Every entry, ended ones too, by place and name in German order, each with the dates its
 *   status and its last execution need.
 */
async function listMaintenance(db: Db, entryIds?: readonly string[]): Promise<ListedMaintenance[]> {
	const repository = createMaintenanceRepository(db);
	const entries = await toEntries(db, await repository.entries(entryIds));
	const dates = groupBy(
		await repository.listedDates(entryIds),
		({ entryId }: DateRecord) => entryId,
	);
	const datesOf = (entryId: string): MaintenanceDate[] =>
		(dates.get(entryId) ?? []).map((record) => toDate(record));
	const logOf = await weeklyOf(db, entries);
	return entries
		.map((entry) => Object.assign(entry, { dates: datesOf(entry.id), weekly: logOf(entry.id) }))
		.toSorted(
			(
				a: Readonly<Pick<MaintenanceEntry, 'name' | 'place'>>,
				b: Readonly<Pick<MaintenanceEntry, 'name' | 'place'>>,
			) => BY_NAME.compare(a.place, b.place) || BY_NAME.compare(a.name, b.name),
		);
}

/**
 * @param files - The files of an entry.
 * @returns Those of one of its dates or confirmations, as the api answers them.
 */
function filesByOwner(files: readonly ListedMaintenanceFile[]): (ownerId: string) => Attachment[] {
	const byOwner = groupBy(files, ({ ownerId }: ListedMaintenanceFile) => ownerId);
	return (ownerId) => (byOwner.get(ownerId) ?? []).map((file) => toAttachment(file));
}

/**
 * @param db - The database, or the transaction of a change.
 * @param entryId - The entry.
 * @returns It with all its dates, confirmations and their files, and its history, or `null` when there is none.
 *   Whether files can be added is for `MaintenanceDetails` to say.
 */
async function maintenanceDetail(
	db: Db,
	entryId: string,
): Promise<Omit<MaintenanceDetail, 'filesEnabled'> | null> {
	const repository = createMaintenanceRepository(db);
	// The entry first: when a change comes in between, the answer holds an old revision with new
	// dates, and a change based on it is refused.
	const record = await repository.findEntry(entryId);
	if (record === null) return null;
	const [entry] = await toEntries(db, [record]);
	const dates = await repository.dates(entryId);
	const events = await repository.events(entryId);
	const files = await createMaintenanceFilesRepository(db).ofEntry(entryId);
	const confirmations = await createMaintenanceWeeksRepository(db).confirmations(entryId);
	const filesOf = filesByOwner(files);
	return {
		...entry,
		confirmations: confirmations.map(({ createdAt, createdBy, id }) => ({
			createdAt: createdAt.toISOString(),
			createdBy,
			files: filesOf(id),
			id,
		})),
		dates: dates.map((date) => toDate(date, filesOf(date.id))),
		history: events.map((event) => toEvent(event, files)),
		reopenableDateId: reversibleClosing(record, dates, events)?.dateId ?? null,
		weekly: (await weeklyOf(db, [entry]))(entry.id),
	};
}

export { intervalOf, listMaintenance, maintenanceDetail, noteOf, toDate };
