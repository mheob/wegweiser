/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
// What each action of the page of an entry sends, and what the page says and focuses after it.
import type { Locale, MaintenanceDetail, MessageKey, Moment, Outage } from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import type { CloseBody } from '#/maintenance/close-draft';
import type { DatePlan } from '#/maintenance/date-dialog';
import type { MaintenanceApi } from '#/maintenance/maintenance-api';
import { formatDue } from '#/tasks/due-date';

interface EntryChange {
	/**
	 * @param revision - The revision of the entry it is based on.
	 * @returns The entry after it, or the code of the refusal.
	 */
	readonly send: (revision: number) => Promise<ApiResult<MaintenanceDetail>>;
	/** What the person did, and what they typed for it: both are kept when they left the page. */
	readonly field: MessageKey;
	readonly text: string;
	/** What the page says after it. */
	readonly done: MessageKey;
	/**
	 * @param after - The entry after it.
	 * @returns The selector of what gets the focus.
	 */
	readonly focus: (after: MaintenanceDetail) => string;
}

/** What a form is about. */
interface Target {
	readonly entry: MaintenanceDetail;
	/** Empty where there is no date yet. */
	readonly dateId: string;
}

/**
 * @param parts - What a person entered.
 * @returns All of it in one line.
 */
const typed = (...parts: readonly (string | null | undefined)[]): string =>
	parts.filter(Boolean).join(' · ');

const record = (dateId: string): string => `#record-${dateId}`;

/**
 * @param api - The API.
 * @param target - The entry and the date that is closed or corrected.
 * @param target.dateId - The date; empty for an earlier execution.
 * @param target.entry - The entry.
 * @param body - What was entered.
 * @returns The change.
 */
function closeChange(api: MaintenanceApi, { dateId, entry }: Target, body: CloseBody): EntryChange {
	const base = { focus: () => record(dateId), text: '' };
	if (body.mode === 'done') {
		return {
			...base,
			done: 'maintenance.detail.doneSaved',
			field: 'maintenance.dialog.done',
			send: async (revision) => api.done(dateId, { ...body.input, revision }),
			text: typed(body.input.note, body.input.participants),
		};
	}
	if (body.mode === 'drop') {
		return {
			...base,
			done: 'maintenance.detail.dropped',
			field: 'maintenance.dialog.drop',
			send: async (revision) => api.drop(dateId, { ...body.input, revision }),
			text: body.input.reason,
		};
	}
	if (body.mode === 'correct') {
		return {
			...base,
			done: 'maintenance.detail.corrected',
			field: 'maintenance.dialog.correct',
			send: async (revision) => api.correct(dateId, { ...body.input, revision }),
			text: typed(body.input.note, body.input.participants),
		};
	}
	const known = new Set(entry.dates.map(({ id }) => id));
	return {
		done: 'maintenance.detail.pastSaved',
		field: 'maintenance.dialog.past',
		focus: (after) => {
			const added = after.dates.find(({ id }) => !known.has(id));
			return added === undefined ? '#log-past' : record(added.id);
		},
		send: async (revision) => api.addPast(entry.id, { ...body.input, revision }),
		text: typed(body.input.note, body.input.participants),
	};
}

/**
 * @param api - The API.
 * @param target - The entry and its open date.
 * @param target.dateId - The date; empty for an entry that is resumed.
 * @param target.entry - The entry.
 * @param plan - The day that was entered.
 * @returns The change.
 */
function planChange(api: MaintenanceApi, { dateId, entry }: Target, plan: DatePlan): EntryChange {
	if (plan.mode === 'due') {
		return {
			done: 'maintenance.detail.moved',
			field: 'maintenance.dialog.moveTitle',
			focus: () => '#open-due',
			send: async (revision) => api.moveDue(dateId, { due: plan.due, revision }),
			text: plan.due,
		};
	}
	if (plan.mode === 'resume') {
		return {
			done: 'maintenance.detail.resumed',
			field: 'maintenance.dialog.resumeTitle',
			focus: ({ weekly }) => (weekly === null ? '#open-date-title' : '#weeks-title'),
			send: async (revision) => api.resume(entry.id, { due: plan.due, revision }),
			text: plan.due,
		};
	}
	const { appointment } = plan;
	return {
		done:
			appointment === null
				? 'maintenance.detail.appointmentRemoved'
				: 'maintenance.detail.appointmentSaved',
		field: 'maintenance.dialog.appointmentTitle',
		focus: () => '#open-appointment',
		send: async (revision) => api.setAppointment(dateId, { appointment, revision }),
		text: typed(appointment?.date, appointment?.time),
	};
}

function outageChange(
	api: MaintenanceApi,
	{ dateId, locale }: { readonly dateId: string; readonly locale: Locale },
	outage: Outage | null,
): EntryChange {
	const moment = (value: Moment | null): string =>
		value === null ? '' : [formatDue(value.date, locale), value.time].filter(Boolean).join(' ');
	return {
		done: outage === null ? 'maintenance.detail.outageRemoved' : 'maintenance.detail.outageSaved',
		field: 'maintenance.dialog.outageTitle',
		focus: () => '#open-outage',
		send: async (revision) => api.setOutage(dateId, { outage, revision }),
		text: outage === null ? '' : typed(outage.text, moment(outage.from), moment(outage.until)),
	};
}

function announceChange(api: MaintenanceApi, dateId: string, on: string | null): EntryChange {
	return {
		done: on === null ? 'maintenance.detail.unannounced' : 'maintenance.detail.announced',
		field: 'maintenance.open.announced',
		focus: () => '#open-announced',
		send: async (revision) => api.setAnnounced(dateId, { on, revision }),
		text: '',
	};
}

function reportChange(api: MaintenanceApi, dateId: string): EntryChange {
	return {
		done: 'maintenance.detail.reportSaved',
		field: 'maintenance.record.reportSeen',
		focus: () => record(dateId),
		send: async (revision) => api.setReport(dateId, { revision, seen: true }),
		text: '',
	};
}

function reopenChange(api: MaintenanceApi, dateId: string): EntryChange {
	return {
		done: 'maintenance.detail.reopened',
		field: 'maintenance.record.reopen',
		focus: () => '#open-date-title',
		send: async (revision) => api.reopen(dateId, { revision }),
		text: '',
	};
}

function endChange(api: MaintenanceApi, entryId: string): EntryChange {
	return {
		done: 'maintenance.detail.ended',
		field: 'maintenance.detail.end',
		focus: () => '#entry-end',
		send: async (revision) => api.end(entryId, { revision }),
		text: '',
	};
}

export type { EntryChange };
export {
	announceChange,
	closeChange,
	endChange,
	outageChange,
	planChange,
	reopenChange,
	reportChange,
};
