/* oxlint-disable typescript/prefer-readonly-parameter-types -- an entry of the contract is a mutable type */
import {
	type ListedMaintenance,
	type MaintenanceDate,
	addDays,
	announceBy,
	missingWeeks,
	needsAppointment,
	outageStart,
} from '@wegweiser/shared';

import type { MAINTENANCE_REMINDER_KINDS } from '#/db/maintenance-tables';

// What the board is reminded of on a day. Days are `yyyy-MM-dd` strings, which compare as text.

/** How long before the due date a missing appointment is reminded of. */
const APPOINTMENT_LEAD_DAYS = 30;
/** How long after the execution a missing report is reminded of. */
const REPORT_GRACE_DAYS = 30;
/** From the Monday of a week to its Sunday, whose month it belongs to. */
const MONDAY_TO_SUNDAY = 6;
const DAY = 1;

type MaintenanceReminderKind = (typeof MAINTENANCE_REMINDER_KINDS)[number];

interface DueReminder {
	readonly kind: MaintenanceReminderKind;
	/** What it is sent once for. */
	readonly key: string;
	readonly dateId?: string;
	/** The day it is about. */
	readonly date?: string;
	/** The month of missing weeks, `yyyy-MM`. */
	readonly month?: string;
}

/**
 * @param day - A day.
 * @returns Its month, `yyyy-MM`.
 */
function monthOf(day: string): string {
	return day.slice(0, 'yyyy-MM'.length);
}

/**
 * @param kind - What it reminds of.
 * @param dateId - The date.
 * @param day - The day that, once moved, makes it a new reminder.
 * @param date - The day it is about. Default: `day`.
 * @returns The reminder.
 */
// oxlint-disable-next-line max-params -- what, of which date, and its days
function ofDate(
	kind: MaintenanceReminderKind,
	dateId: string,
	day: string,
	date = day,
): DueReminder {
	return { date, dateId, key: `${dateId}:${day}`, kind };
}

/**
 * @param entry - An entry in use.
 * @param date - Its open date.
 * @param today - The day in Berlin.
 * @returns Whether an appointment is missing, up to the due date.
 */
function isAppointmentLate(
	entry: ListedMaintenance,
	date: MaintenanceDate,
	today: string,
): boolean {
	const isExternal = entry.performer === 'provider' || entry.performer === 'property_management';
	if (!isExternal || date.appointment !== null || !needsAppointment(entry.interval)) return false;
	return today >= addDays(date.due, -APPOINTMENT_LEAD_DAYS) && today <= date.due;
}

/**
 * @param entry - An entry in use.
 * @param date - Its open date.
 * @param today - The day in Berlin.
 * @returns The reminder to announce its outage, from the last day to do so until it begins.
 */
function ofOutage(entry: ListedMaintenance, date: MaintenanceDate, today: string): DueReminder[] {
	const start = outageStart(date);
	const by = announceBy(date, entry.announceDays);
	if (start === null || by === null || date.announcedOn !== null) return [];
	return today >= by && today <= start ? [ofDate('announce', date.id, start, by)] : [];
}

/**
 * @param entry - An entry in use.
 * @param date - Its open date.
 * @param today - The day in Berlin.
 * @returns The reminders of the date.
 */
function ofOpenDate(entry: ListedMaintenance, date: MaintenanceDate, today: string): DueReminder[] {
	const { due, id } = date;
	return [
		...(isAppointmentLate(entry, date, today) ? [ofDate('appointment', id, due)] : []),
		...ofOutage(entry, date, today),
		...(today > due ? [ofDate('overdue', id, due)] : []),
	];
}

/**
 * @param entry - An entry, which may have ended.
 * @param date - A date that was done.
 * @param today - The day in Berlin.
 * @returns Whether its report is late.
 */
function isReportLate(entry: ListedMaintenance, date: MaintenanceDate, today: string): boolean {
	if (!entry.reportExpected || date.reportSeenAt !== null || date.doneOn === null) return false;
	return today >= addDays(date.doneOn, REPORT_GRACE_DAYS);
}

/**
 * @param entry - An entry in use.
 * @param today - The day in Berlin.
 * @returns The reminder of the previous month's missing weeks, if there are any.
 */
function ofWeeks(entry: ListedMaintenance, today: string): DueReminder[] {
	const { weekly } = entry;
	if (weekly === null) return [];
	const firstDay = `${monthOf(today)}-01`;
	const month = monthOf(addDays(firstDay, -DAY));
	// A week is missing from the 10th on, so none is before that.
	const isMissing = missingWeeks(weekly, today).some(
		(week) => monthOf(addDays(week, MONDAY_TO_SUNDAY)) === month,
	);
	return isMissing ? [{ key: month, kind: 'weeks', month }] : [];
}

/**
 * @param entry - An entry. An ended one asks for reports only.
 * @param pastDateIds - The executions that were added as past ones: nobody waits for their reports.
 * @param today - The day in Berlin.
 * @returns What it is to be reminded of today, whether or not that was done before.
 */
function dueReminders(
	entry: ListedMaintenance,
	pastDateIds: ReadonlySet<string>,
	today: string,
): DueReminder[] {
	const isInUse = entry.endedAt === null;
	const ofDates = entry.dates.flatMap((date): DueReminder[] => {
		if (date.state === 'open') return isInUse ? ofOpenDate(entry, date, today) : [];
		if (date.state !== 'done' || pastDateIds.has(date.id)) return [];
		if (!isReportLate(entry, date, today)) return [];
		return [{ date: date.doneOn ?? undefined, dateId: date.id, key: date.id, kind: 'report' }];
	});
	return isInUse ? [...ofDates, ...ofWeeks(entry, today)] : ofDates;
}

/**
 * @param entry - An entry with its responsible people.
 * @param board - The ids of all active board members.
 * @returns Whom to remind: the responsible people among them, else all of them.
 */
function reminderRecipients(
	entry: Pick<ListedMaintenance, 'responsible'>,
	board: readonly string[],
): string[] {
	const responsible = board.filter((id) => entry.responsible.some((person) => person.id === id));
	return responsible.length > 0 ? responsible : [...board];
}

export type { DueReminder, MaintenanceReminderKind };
export { dueReminders, reminderRecipients };
