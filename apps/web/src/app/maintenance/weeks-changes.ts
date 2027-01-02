/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
// What each action on the weeks of an entry sends, and what the page says and focuses after it.
import type { ApiErrorCode, MaintenanceDetail, MessageKey, Translator } from '@wegweiser/shared';

import type { ConfirmWeeksBody } from '#/maintenance/confirm-weeks-dialog';
import type { DropWeeksBody } from '#/maintenance/drop-weeks-dialog';
import type { EntryChange } from '#/maintenance/entry-changes';
import type { MaintenanceApi } from '#/maintenance/maintenance-api';
import { actionProblem } from '#/maintenance/maintenance-problem-text';
import { enterable } from '#/maintenance/week-choice';
import { weeksText } from '#/maintenance/weeks-text';
import { todayInBerlin } from '#/tasks/due-date';

const focusTitle = (): string => '#weeks-title';

/**
 * @param api - The API.
 * @param entryId - The entry.
 * @param body - What was entered.
 * @param body.files - The files that belong to the weeks.
 * @param body.weeks - The weeks with their results.
 * @param parts - What it needs from the page.
 * @param parts.attach - Uploads files to a confirmation. Called as soon as the weeks are confirmed,
 *   also when the person has left the page.
 * @param parts.t - The translator.
 * @returns The change.
 */
// oxlint-disable-next-line max-params -- where, what and how
function confirmWeeksChange(
	api: MaintenanceApi,
	entryId: string,
	{ files, weeks }: ConfirmWeeksBody,
	{
		attach,
		t,
	}: {
		readonly attach: (confirmationId: string, files: readonly File[]) => void;
		readonly t: Translator;
	},
): EntryChange {
	const notes = weeks
		.filter(({ note }) => note !== null)
		.map(({ note, week }) =>
			t('maintenance.weeks.lineOf', { text: note ?? '', week: weeksText([week], t) }),
		);
	return {
		done: 'maintenance.weeks.confirmed',
		field: 'maintenance.weeks.confirmTitle',
		focus: ({ confirmationId }) =>
			confirmationId === undefined ? focusTitle() : `#confirmation-${confirmationId}`,
		send: async (revision) => {
			const result = await api.confirmWeeks(entryId, { revision, weeks });
			if (result.ok && result.value.confirmationId !== undefined && files.length > 0) {
				attach(result.value.confirmationId, files);
			}
			return result;
		},
		text: [
			weeksText(
				weeks.map(({ week }) => week),
				t,
			),
			...notes,
			...files.map(({ name }) => name),
		].join(' · '),
	};
}

// oxlint-disable-next-line max-params -- where, what and how
function dropWeeksChange(
	api: MaintenanceApi,
	entryId: string,
	body: DropWeeksBody,
	t: Translator,
): EntryChange {
	return {
		done: 'maintenance.weeks.dropped',
		field: 'maintenance.weeks.dropTitle',
		focus: focusTitle,
		send: async (revision) => api.dropWeeks(entryId, { ...body, revision }),
		text: t('maintenance.weeks.lineOf', { text: body.reason, week: weeksText(body.weeks, t) }),
	};
}

// oxlint-disable-next-line max-params -- where, what and how
function resetWeeksChange(
	api: MaintenanceApi,
	entryId: string,
	weeks: readonly string[],
	t: Translator,
): EntryChange {
	return {
		done: 'maintenance.weeks.resetDone',
		field: 'maintenance.weeks.reset',
		focus: focusTitle,
		send: async (revision) => api.resetWeeks(entryId, { revision, weeks: [...weeks] }),
		text: weeksText(weeks, t),
	};
}

/**
 * @param code - Why a form for weeks was refused.
 * @param weeks - Its weeks.
 * @param entry - The entry as it is now.
 * @returns The text: weeks that are left can be saved again, the others not.
 */
function weeksProblem(
	code: ApiErrorCode,
	weeks: readonly string[],
	entry: MaintenanceDetail,
): MessageKey {
	if (code !== 'maintenance_changed' && code !== 'maintenance_date_closed') {
		return actionProblem(code);
	}
	return enterable(weeks, entry, todayInBerlin(new Date())).length === 0
		? 'maintenance.weeks.closed'
		: 'maintenance.dialog.changed';
}

export { confirmWeeksChange, dropWeeksChange, resetWeeksChange, weeksProblem };
