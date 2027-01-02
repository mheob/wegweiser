/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
// How a line of "to do" reads, on the page and on the start page card.
import {
	type AttentionPoint,
	isoWeekOf,
	type Locale,
	type MaintenanceDate,
	type MessageKey,
	outageStart,
	type Translator,
} from '@wegweiser/shared';

import { performerText } from '#/maintenance/interval-text';
import type { ToDoLine } from '#/maintenance/maintenance-groups';
import type { MaintenanceStatus } from '#/maintenance/maintenance-status-chip';
import { weeksText } from '#/maintenance/weeks-text';
import { formatDue } from '#/tasks/due-date';

/** What the wording of a line needs. */
interface ToDoTexts {
	readonly locale: Locale;
	readonly t: Translator;
	readonly today: string;
}

interface ShownToDo {
	readonly detail: string;
	readonly entryId: string;
	/** Whether the property management is to be asked. */
	readonly followUp: boolean;
	readonly id: string;
	readonly name: string;
	readonly performer: string;
	readonly status: MaintenanceStatus;
}

/**
 * @param date - A date with an outage that is to be announced.
 * @param by - The last day to announce it.
 * @param texts - How to word it.
 * @param texts.locale - The language of the days.
 * @param texts.t - The translator.
 * @returns When the outage starts and until when to announce it.
 */
function announceText(date: MaintenanceDate, by: string, { locale, t }: ToDoTexts): string {
	const start = outageStart(date);
	return t('maintenance.announceOutage', {
		date: formatDue(by, locale),
		start: start === null ? '' : formatDue(start, locale),
	});
}

function dateText({ kind, on }: AttentionPoint, date: MaintenanceDate, texts: ToDoTexts): string {
	const { locale, t } = texts;
	if (kind === 'announce') return announceText(date, on, texts);
	const [key, day]: [MessageKey, string] =
		kind === 'report_missing' ? ['maintenance.doneOn', on] : ['maintenance.due', date.due];
	return t(key, { date: formatDue(day, locale) });
}

/**
 * @param line - A line of the things to do.
 * @param texts - How to word it.
 * @param texts.locale - The language of the days.
 * @param texts.t - The translator.
 * @param texts.today - The day in Berlin; weeks of another year than its week are named with theirs.
 * @returns What the line shows.
 */
function shownToDo(line: ToDoLine, texts: ToDoTexts): ShownToDo {
	const { t, today } = texts;
	const { entry } = line;
	const shown = { entryId: entry.id, name: entry.name, performer: performerText(entry, t) };
	if ('weeks' in line) {
		const detail = weeksText(line.weeks, t, isoWeekOf(today).year);
		return { ...shown, detail, followUp: false, id: `${entry.id}-weeks`, status: 'missing' };
	}
	const { date, point } = line;
	return {
		...shown,
		detail: dateText(point, date, texts),
		followUp: point.kind === 'overdue' && entry.performer === 'property_management',
		id: `${date.id}-${point.kind}`,
		status: point.kind,
	};
}

export type { ShownToDo };
export { shownToDo };
