import type {
	ExecutionResult,
	Locale,
	MaintenanceDate,
	MessageKey,
	Moment,
	Translator,
} from '@wegweiser/shared';

import { formatDue } from '#/tasks/due-date';

const RESULT_KEYS: Readonly<Record<ExecutionResult, MessageKey>> = {
	defect: 'maintenance.record.defect',
	no_findings: 'maintenance.record.noFindings',
};

/**
 * @param outage - The outage of a date.
 * @param outage.from - When it begins.
 * @param outage.until - When it ends, if that is known.
 * @param locale - The language of the days.
 * @param translate - The texts.
 * @returns When it begins, and when it ends if that is known.
 */
function outagePeriod(
	{ from, until }: NonNullable<MaintenanceDate['outage']>,
	locale: Locale,
	translate: Translator,
): string {
	const moment = ({ date, time }: Moment): string =>
		translate(time === null ? 'maintenance.on' : 'maintenance.at', {
			date: formatDue(date, locale),
			time: time ?? '',
		});
	return until === null
		? moment(from)
		: translate('maintenance.open.period', { from: moment(from), until: moment(until) });
}

export { outagePeriod, RESULT_KEYS };
