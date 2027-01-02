/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
// What one line of the history of an entry says happened.
import {
	isoWeekOf,
	type Locale,
	type MaintenanceEvent,
	type MaintenanceEventKind,
	type MessageKey,
	type Translator,
} from '@wegweiser/shared';

import { formatDue } from '#/tasks/due-date';

const KIND_KEYS: Readonly<
	Record<Exclude<MaintenanceEventKind, 'file_added' | 'file_removed'>, MessageKey>
> = {
	announced: 'maintenance.history.announced',
	appointment: 'maintenance.history.appointment',
	created: 'maintenance.history.created',
	done: 'maintenance.history.done',
	dropped: 'maintenance.history.dropped',
	due: 'maintenance.history.due',
	ended: 'maintenance.history.ended',
	outage: 'maintenance.history.outage',
	past: 'maintenance.history.past',
	record: 'maintenance.history.record',
	reopened: 'maintenance.history.reopened',
	report: 'maintenance.history.report',
	resumed: 'maintenance.history.resumed',
	updated: 'maintenance.history.updated',
	weeks_confirmed: 'maintenance.history.weeksConfirmed',
	weeks_dropped: 'maintenance.history.weeksDropped',
	weeks_reset: 'maintenance.history.weeksReset',
};

/** The names of the changed fields, as the forms call them. */
const FIELD_KEYS: Readonly<Partial<Record<string, MessageKey>>> = {
	announceDays: 'maintenance.form.announceDays',
	doneOn: 'maintenance.dialog.day',
	interval: 'maintenance.form.unit',
	kind: 'maintenance.form.kind',
	name: 'maintenance.form.name',
	note: 'maintenance.dialog.note',
	participants: 'maintenance.dialog.participants',
	performer: 'maintenance.form.performer',
	place: 'maintenance.form.place',
	providerId: 'maintenance.form.provider',
	reportExpected: 'maintenance.detail.report',
	reportSeen: 'maintenance.dialog.reportSeen',
	responsibleIds: 'maintenance.form.responsible',
	result: 'maintenance.dialog.result',
};

function fileText({ file, kind }: MaintenanceEvent, t: Translator): string {
	const added = kind === 'file_added';
	if (typeof file === 'string') {
		const key = added ? 'maintenance.history.fileAdded' : 'maintenance.history.fileRemoved';
		return t(key, { file });
	}
	return t(added ? 'maintenance.history.fileAddedGone' : 'maintenance.history.fileRemovedGone');
}

function weeksText(weeks: readonly string[], t: Translator): string {
	return weeks
		.map((start) => {
			const { week, year } = isoWeekOf(start);
			return t('maintenance.history.week', { week: String(week), year: String(year) });
		})
		.join(', ');
}

function whatText(event: MaintenanceEvent, t: Translator): string {
	const { fields, kind, weeks = [] } = event;
	if (kind === 'file_added' || kind === 'file_removed') return fileText(event, t);
	const names = fields.map((field) => {
		const key = FIELD_KEYS[field];
		return key === undefined ? field : t(key);
	});
	return t(KIND_KEYS[kind], {
		count: weeks.length,
		fields: names.join(', '),
		weeks: weeksText(weeks, t),
	});
}

/**
 * @param event - One change.
 * @param t - The translator.
 * @param locale - The language of the date.
 * @returns What happened, with the due date of the date it is about.
 */
function eventText(event: MaintenanceEvent, t: Translator, locale: Locale): string {
	const what = whatText(event, t);
	// A file belongs to an execution that the log shows; its line stays short.
	const isFile = event.kind === 'file_added' || event.kind === 'file_removed';
	return event.date === null || isFile
		? what
		: t('maintenance.history.about', { date: formatDue(event.date, locale), what });
}

export { eventText };
