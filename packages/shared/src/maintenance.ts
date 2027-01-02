// zod/mini with named imports, as in `#/api`.
import {
	array,
	boolean,
	discriminatedUnion,
	enum as zodEnum,
	extend,
	gte,
	int,
	int32,
	iso,
	literal,
	lte,
	maxLength,
	minLength,
	nullable,
	number,
	object,
	optional,
	refine,
	strictObject,
	string,
	toLowerCase,
	trim,
	uuid,
	type infer as Infer,
} from 'zod/mini';

import { attachmentSchema } from '#/attachments';
import { shownProviderSchema } from '#/fields';
import { EXECUTION_RESULTS } from '#/maintenance-results';
import { maintenanceConfirmationSchema, weeklyLogSchema } from '#/maintenance-week-log';
import { isWeekly } from '#/maintenance-weeks';
import { personRefSchema } from '#/person-ref';
import { richTextSchema, richTextShapeSchema } from '#/rich-text';
import {
	chosenDateSchema,
	distinctIds,
	optionalText,
	requiredLine,
	withoutNull,
} from '#/schema-parts';
import { personIdSchema } from '#/tasks';

const MAX_MAINTENANCE_NAME = 200;
const MAX_MAINTENANCE_PLACE = 100;
/** Every n weeks, months or years. */
const MAX_INTERVAL_COUNT = 60;
const MAX_ANNOUNCE_DAYS = 90;
const MAX_OUTAGE_TEXT = 500;
const MAX_EXECUTION_NOTE = 2000;
const MAX_PARTICIPANTS = 500;
const MAX_DROP_REASON = 500;
/** How long the files and the participants of an execution are kept, counted from its day. */
const MAINTENANCE_RETENTION_YEARS = 10;
const FIRST_DAY = '2000-01-01';
const LAST_DAY = '2099-12-31';

const MAINTENANCE_KINDS = ['maintenance', 'inspection', 'own_check'] as const;
type MaintenanceKind = (typeof MAINTENANCE_KINDS)[number];

const MAINTENANCE_PERFORMERS = [
	'provider',
	'property_management',
	'house_staff',
	'lift_attendants',
	'board',
] as const;
type MaintenancePerformer = (typeof MAINTENANCE_PERFORMERS)[number];

const DATE_STATES = ['open', 'done', 'dropped', 'not_done'] as const;
type DateState = (typeof DATE_STATES)[number];

const MAINTENANCE_EVENT_KINDS = [
	'created',
	'updated',
	'ended',
	'resumed',
	'due',
	'appointment',
	'outage',
	'announced',
	'done',
	'dropped',
	'record',
	'report',
	'reopened',
	'past',
	'file_added',
	'file_removed',
	'weeks_confirmed',
	'weeks_dropped',
	'weeks_reset',
] as const;
type MaintenanceEventKind = (typeof MAINTENANCE_EVENT_KINDS)[number];

// Far off years would take the rhythm forever, or fill the log with thousands of skipped dates.
const withinYears = refine<string>(
	(day: string) => day >= FIRST_DAY && day <= LAST_DAY,
	'year out of range',
);
/** A day a person enters for a maintenance. */
const enteredDaySchema = chosenDateSchema.check(withinYears);
/** `HH:MM`, read as it is written, so that a value that comes back can be sent again. */
const timeSchema = iso.time({ precision: -1 });

const kindSchema = zodEnum(MAINTENANCE_KINDS);
const performerSchema = zodEnum(MAINTENANCE_PERFORMERS);
const resultSchema = zodEnum(EXECUTION_RESULTS);

const onceSchema = strictObject({ unit: literal('once') });
const countSchema = number().check(int(), gte(1), lte(MAX_INTERVAL_COUNT));
const intervalSchema = discriminatedUnion('unit', [
	onceSchema,
	strictObject({ count: countSchema, unit: literal(['week', 'month', 'year']) }),
]);
const storedCountSchema = number().check(int(), gte(1));
/** Without the write limits: what is stored is always readable. */
const storedIntervalSchema = discriminatedUnion('unit', [
	onceSchema,
	object({ count: storedCountSchema, unit: literal(['week', 'month', 'year']) }),
]);
type MaintenanceInterval = Infer<typeof intervalSchema>;

/** A day, or a day with a time (`HH:MM`). */
const momentSchema = strictObject({ date: enteredDaySchema, time: nullable(timeSchema) });
type Moment = Infer<typeof momentSchema>;

const outageTextSchema = string().check(
	trim(),
	minLength(1),
	maxLength(MAX_OUTAGE_TEXT),
	withoutNull,
);

const endsAfterStart = refine<{ from: Moment; until: Moment | null }>(
	({ from, until }: Readonly<{ from: Moment; until: Moment | null }>) => {
		if (until === null) return true;
		if (until.date !== from.date) return until.date > from.date;
		// Without a time the day as a whole is meant.
		return from.time === null || until.time === null || until.time >= from.time;
	},
	'must not end before it begins',
);

/** When something is out of service, and what. */
const outageSchema = strictObject({
	from: momentSchema,
	text: outageTextSchema,
	until: nullable(momentSchema),
}).check(endsAfterStart);
type Outage = Infer<typeof outageSchema>;

const entryShape = {
	/** Days ahead an outage is announced, null when none is expected. */
	announceDays: nullable(number().check(int(), gte(0), lte(MAX_ANNOUNCE_DAYS))),
	interval: intervalSchema,
	kind: kindSchema,
	name: requiredLine(MAX_MAINTENANCE_NAME),
	note: nullable(richTextSchema),
	performer: performerSchema,
	place: requiredLine(MAX_MAINTENANCE_PLACE),
	/** Set exactly when a provider carries it out. */
	providerId: nullable(uuid().check(toLowerCase())),
	reportExpected: boolean(),
	responsibleIds: array(personIdSchema).check(distinctIds),
};

interface Performed {
	performer: MaintenancePerformer;
	providerId: string | null;
}

const providerMatches = refine<Performed>(
	({ performer, providerId }: Readonly<Performed>) =>
		(performer === 'provider') === (providerId !== null),
	'a provider is named exactly when one carries it out',
);

interface Expected {
	announceDays: number | null;
	interval: MaintenanceInterval;
	reportExpected: boolean;
}

const weeklyExpectsNothing = refine<Expected>(
	({ announceDays, interval, reportExpected }: Readonly<Expected>) =>
		!isWeekly(interval) || (announceDays === null && !reportExpected),
	'a weekly entry expects no report and no outage',
);

/** The revision of the entry a change is based on; an older one is refused. */
const revisionSchema = int32().check(gte(1));

const maintenanceInputSchema = strictObject(entryShape).check(
	providerMatches,
	weeklyExpectsNothing,
);
type MaintenanceInput = Infer<typeof maintenanceInputSchema>;

const createMaintenanceSchema = strictObject({ ...entryShape, due: enteredDaySchema }).check(
	providerMatches,
	weeklyExpectsNothing,
);
type CreateMaintenanceRequest = Infer<typeof createMaintenanceSchema>;

const updateMaintenanceSchema = strictObject({ ...entryShape, revision: revisionSchema }).check(
	providerMatches,
	weeklyExpectsNothing,
);
type UpdateMaintenanceRequest = Infer<typeof updateMaintenanceSchema>;

/** For what needs nothing but the revision: ending, deleting, taking a closing back. */
const maintenanceRevisionSchema = strictObject({ revision: revisionSchema });
type MaintenanceRevisionRequest = Infer<typeof maintenanceRevisionSchema>;

const resumeMaintenanceSchema = strictObject({ due: enteredDaySchema, revision: revisionSchema });
type ResumeMaintenanceRequest = Infer<typeof resumeMaintenanceSchema>;

const maintenanceDueSchema = strictObject({ due: enteredDaySchema, revision: revisionSchema });
type MaintenanceDueRequest = Infer<typeof maintenanceDueSchema>;

const maintenanceAppointmentSchema = strictObject({
	appointment: nullable(momentSchema),
	revision: revisionSchema,
});
type MaintenanceAppointmentRequest = Infer<typeof maintenanceAppointmentSchema>;

const maintenanceOutageSchema = strictObject({
	outage: nullable(outageSchema),
	revision: revisionSchema,
});
type MaintenanceOutageRequest = Infer<typeof maintenanceOutageSchema>;

const maintenanceAnnouncedSchema = strictObject({
	on: nullable(enteredDaySchema),
	revision: revisionSchema,
});
type MaintenanceAnnouncedRequest = Infer<typeof maintenanceAnnouncedSchema>;

const executionNoteSchema = optionalText(
	string().check(maxLength(MAX_EXECUTION_NOTE), withoutNull),
);
/** Why a date or a week is dropped. */
const dropReasonSchema = string().check(
	trim(),
	minLength(1),
	maxLength(MAX_DROP_REASON),
	withoutNull,
);

const executionShape = {
	doneOn: enteredDaySchema,
	note: executionNoteSchema,
	participants: optionalText(string().check(maxLength(MAX_PARTICIPANTS), withoutNull)),
	reportSeen: boolean(),
	result: resultSchema,
};
/** One execution as a person records it. */
const executionSchema = strictObject(executionShape);
type Execution = Infer<typeof executionSchema>;

/** The next due date a person confirms; null only for a single date. */
const nextSchema = nullable(enteredDaySchema);

const doneMaintenanceSchema = strictObject({
	...executionShape,
	next: nextSchema,
	revision: revisionSchema,
});
type DoneMaintenanceRequest = Infer<typeof doneMaintenanceSchema>;

const dropMaintenanceSchema = strictObject({
	next: nextSchema,
	reason: dropReasonSchema,
	revision: revisionSchema,
});
type DropMaintenanceRequest = Infer<typeof dropMaintenanceSchema>;

const recordMaintenanceSchema = strictObject({ ...executionShape, revision: revisionSchema });
type RecordMaintenanceRequest = Infer<typeof recordMaintenanceSchema>;

const maintenanceReportSchema = strictObject({ revision: revisionSchema, seen: boolean() });
type MaintenanceReportRequest = Infer<typeof maintenanceReportSchema>;

/** An execution from before; without a due date of its own it was due on the day it was done. */
const pastMaintenanceSchema = strictObject({
	...executionShape,
	due: optional(enteredDaySchema),
	revision: revisionSchema,
});
type PastMaintenanceRequest = Infer<typeof pastMaintenanceSchema>;

const dateSchema = iso.date();
const timestampSchema = iso.datetime();
/** Without the write limits, as every response schema. */
const shownMomentSchema = object({ date: dateSchema, time: nullable(timeSchema) });
const shownOutageSchema = object({
	from: shownMomentSchema,
	text: string(),
	until: nullable(shownMomentSchema),
});

/** One due date of an entry: the open one, or a line of the log. */
const maintenanceDateSchema = object({
	announcedOn: nullable(dateSchema),
	appointment: nullable(shownMomentSchema),
	doneOn: nullable(dateSchema),
	dropReason: nullable(string()),
	/** As it was last moved. */
	due: dateSchema,
	/** Oldest first. Only a date that was done has any; the list of entries leaves them out. */
	files: array(attachmentSchema),
	id: uuid(),
	note: nullable(string()),
	originalDue: dateSchema,
	outage: nullable(shownOutageSchema),
	participants: nullable(string()),
	reportSeenAt: nullable(timestampSchema),
	result: nullable(resultSchema),
	state: zodEnum(DATE_STATES),
});
type MaintenanceDate = Infer<typeof maintenanceDateSchema>;

const maintenanceEntrySchema = object({
	announceDays: nullable(number()),
	/** Null while the entry is in use. */
	endedAt: nullable(timestampSchema),
	id: uuid(),
	interval: storedIntervalSchema,
	kind: kindSchema,
	name: string(),
	note: nullable(richTextShapeSchema),
	performer: performerSchema,
	place: string(),
	provider: nullable(shownProviderSchema),
	reportExpected: boolean(),
	/** Without those who have lost the role Beirat. */
	responsible: array(personRefSchema),
	revision: revisionSchema,
	/** The day the rhythm is counted from. */
	rhythmStart: dateSchema,
});
type MaintenanceEntry = Infer<typeof maintenanceEntrySchema>;

/**
 * In the list: the open date and the closed ones that the status and the last execution need, or the
 * weeks of a weekly entry.
 */
const listedMaintenanceSchema = extend(maintenanceEntrySchema, {
	dates: array(maintenanceDateSchema),
	/** Null for every other interval than every week. */
	weekly: nullable(weeklyLogSchema),
});
type ListedMaintenance = Infer<typeof listedMaintenanceSchema>;

const maintenanceListResponseSchema = object({ entries: array(listedMaintenanceSchema) });
type MaintenanceListResponse = Infer<typeof maintenanceListResponseSchema>;

/** The name of a file while it exists. */
const eventFileSchema = nullable(string());

/** Who changed what and when, without any text a person wrote but the name of a file. */
const maintenanceEventSchema = object({
	actor: personRefSchema,
	/** The due date of the date it is about, after the change; null for one of the entry. */
	date: nullable(dateSchema),
	/** The names of the changed fields. */
	fields: array(string()),
	/** The file of a `file_…` event, null once it no longer exists. */
	file: optional(eventFileSchema),
	id: string(),
	kind: zodEnum(MAINTENANCE_EVENT_KINDS),
	occurredAt: timestampSchema,
	/** The Mondays of the weeks of a `weeks_…` event, oldest first. */
	weeks: optional(array(dateSchema)),
});
type MaintenanceEvent = Infer<typeof maintenanceEventSchema>;

/** An entry with all its dates, newest first, and its history. Changes of a date answer it too. */
const maintenanceDetailSchema = extend(listedMaintenanceSchema, {
	/** Set when the change moved the start of an announced outage and removed the tick. */
	announcementReset: optional(literal(true)),
	/** Of the weeks that the change confirmed: where their files go. */
	confirmationId: optional(uuid()),
	/** Of a weekly entry, oldest first; the marks of its weeks name them. */
	confirmations: array(maintenanceConfirmationSchema),
	/** Whether files can be added: false without a configured storage. */
	filesEnabled: boolean(),
	history: array(maintenanceEventSchema),
	/** The date whose closing can be taken back right now, by the rule of the route `reopen`. */
	reopenableDateId: nullable(uuid()),
});
type MaintenanceDetail = Infer<typeof maintenanceDetailSchema>;

const maintenancePersonSchema = object({ id: uuid(), name: string() });
/** Who can be made responsible: the active people with the role Beirat. */
const maintenancePeopleResponseSchema = object({ people: array(maintenancePersonSchema) });
type MaintenancePeopleResponse = Infer<typeof maintenancePeopleResponseSchema>;

export type {
	CreateMaintenanceRequest,
	DateState,
	DoneMaintenanceRequest,
	DropMaintenanceRequest,
	Execution,
	ListedMaintenance,
	MaintenanceAnnouncedRequest,
	MaintenanceAppointmentRequest,
	MaintenanceDate,
	MaintenanceDetail,
	MaintenanceDueRequest,
	MaintenanceEntry,
	MaintenanceEvent,
	MaintenanceEventKind,
	MaintenanceInput,
	MaintenanceInterval,
	MaintenanceKind,
	MaintenanceListResponse,
	MaintenanceOutageRequest,
	MaintenancePeopleResponse,
	MaintenancePerformer,
	MaintenanceReportRequest,
	MaintenanceRevisionRequest,
	Moment,
	Outage,
	PastMaintenanceRequest,
	RecordMaintenanceRequest,
	ResumeMaintenanceRequest,
	UpdateMaintenanceRequest,
};
export {
	createMaintenanceSchema,
	DATE_STATES,
	doneMaintenanceSchema,
	dropMaintenanceSchema,
	dropReasonSchema,
	enteredDaySchema,
	executionNoteSchema,
	executionSchema,
	FIRST_DAY,
	LAST_DAY,
	MAINTENANCE_EVENT_KINDS,
	MAINTENANCE_KINDS,
	MAINTENANCE_PERFORMERS,
	MAINTENANCE_RETENTION_YEARS,
	maintenanceAnnouncedSchema,
	maintenanceAppointmentSchema,
	maintenanceDateSchema,
	maintenanceDetailSchema,
	maintenanceDueSchema,
	maintenanceInputSchema,
	maintenanceListResponseSchema,
	maintenanceOutageSchema,
	maintenancePeopleResponseSchema,
	maintenanceReportSchema,
	maintenanceRevisionSchema,
	MAX_ANNOUNCE_DAYS,
	MAX_DROP_REASON,
	MAX_EXECUTION_NOTE,
	MAX_INTERVAL_COUNT,
	MAX_MAINTENANCE_NAME,
	MAX_MAINTENANCE_PLACE,
	MAX_OUTAGE_TEXT,
	MAX_PARTICIPANTS,
	outageSchema,
	pastMaintenanceSchema,
	recordMaintenanceSchema,
	resumeMaintenanceSchema,
	revisionSchema,
	updateMaintenanceSchema,
};
export { EXECUTION_RESULTS, type ExecutionResult } from '#/maintenance-results';
