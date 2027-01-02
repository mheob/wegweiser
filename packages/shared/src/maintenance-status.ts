// What of a maintenance entry needs someone. Days are `yyyy-MM-dd` strings, which compare as text.

import type { MaintenanceDate, MaintenanceEntry, MaintenanceInterval } from '#/maintenance';
import { addDays } from '#/maintenance-rhythm';

/** How long before the last day to announce an outage it is asked for. */
const ANNOUNCE_LEAD_DAYS = 14;
/** How long before the due date a missing appointment is asked for. */
const APPOINTMENT_LEAD_DAYS = 30;
/** Rarer work needs no appointment in advance: three months, or as many weeks. */
const APPOINTMENT_MIN_MONTHS = 3;
const APPOINTMENT_MIN_WEEKS = 13;

type Attention = 'overdue' | 'announce' | 'appointment_missing' | 'report_missing';

interface AttentionPoint {
	kind: Attention;
	dateId: string;
	/** The day it has to happen by; for a missing report the day it was done. */
	on: string;
}

type AttentionEntry = Readonly<
	Pick<MaintenanceEntry, 'announceDays' | 'endedAt' | 'interval' | 'performer' | 'reportExpected'>
>;

type AttentionDate = Readonly<
	Pick<
		MaintenanceDate,
		'announcedOn' | 'appointment' | 'doneOn' | 'due' | 'id' | 'outage' | 'reportSeenAt' | 'state'
	>
>;

/**
 * @param date - The appointment and the outage of a date.
 * @returns The day the outage begins, or the appointment while no outage is known.
 */
function outageStart(date: Pick<AttentionDate, 'appointment' | 'outage'>): string | null {
	return date.outage?.from.date ?? date.appointment?.date ?? null;
}

/**
 * @param date - The appointment and the outage of a date.
 * @param announceDays - How many days ahead an outage is announced, null when none is expected.
 * @returns The last day to announce it, or null when there is none.
 */
function announceBy(
	date: Pick<AttentionDate, 'appointment' | 'outage'>,
	announceDays: number | null,
): string | null {
	const start = outageStart(date);
	return start === null || announceDays === null ? null : addDays(start, -announceDays);
}

/** The shortest interval per unit with an appointment in advance; a year and `once` always have one. */
const APPOINTMENT_MIN_COUNT = {
	month: APPOINTMENT_MIN_MONTHS,
	week: APPOINTMENT_MIN_WEEKS,
	year: 1,
} as const;

function needsAppointment(interval: MaintenanceInterval): boolean {
	return interval.unit === 'once' || interval.count >= APPOINTMENT_MIN_COUNT[interval.unit];
}

function isAnnouncementDue(entry: AttentionEntry, date: AttentionDate, today: string): boolean {
	const start = outageStart(date);
	const by = announceBy(date, entry.announceDays);
	if (start === null || by === null || date.announcedOn !== null) return false;
	return today >= addDays(by, -ANNOUNCE_LEAD_DAYS) && today <= start;
}

function isAppointmentMissing(entry: AttentionEntry, date: AttentionDate, today: string): boolean {
	const external = entry.performer === 'provider' || entry.performer === 'property_management';
	if (!external || date.appointment !== null || !needsAppointment(entry.interval)) return false;
	return today >= addDays(date.due, -APPOINTMENT_LEAD_DAYS);
}

function openPoints(entry: AttentionEntry, date: AttentionDate, today: string): AttentionPoint[] {
	const points: AttentionPoint[] = [];
	const add = (kind: Attention, on: string): void => {
		points.push({ dateId: date.id, kind, on });
	};

	if (date.due < today) add('overdue', date.due);
	const by = announceBy(date, entry.announceDays);
	if (by !== null && isAnnouncementDue(entry, date, today)) add('announce', by);
	if (isAppointmentMissing(entry, date, today)) add('appointment_missing', date.due);
	return points;
}

/**
 * @param entry - An entry.
 * @param dates - Its dates.
 * @param today - The day in Berlin.
 * @returns What needs someone, in the order of the dates. An ended entry asks for reports only.
 */
function attentionOf(
	entry: AttentionEntry,
	dates: readonly AttentionDate[],
	today: string,
): AttentionPoint[] {
	return dates.flatMap((date) => {
		if (date.state === 'open') {
			return entry.endedAt === null ? openPoints(entry, date, today) : [];
		}
		const reportMissing =
			date.state === 'done' && entry.reportExpected && date.reportSeenAt === null;
		return reportMissing && date.doneOn !== null
			? [{ dateId: date.id, kind: 'report_missing', on: date.doneOn }]
			: [];
	});
}

export type { Attention, AttentionPoint };
export { announceBy, attentionOf, needsAppointment, outageStart };
