import {
	type ApiErrorCode,
	MAX_FIELDS,
	MAX_OPTIONS,
	type MessageKey,
	type Translator,
} from '@wegweiser/shared';

const KEYS: Readonly<Partial<Record<ApiErrorCode, MessageKey>>> = {
	forbidden: 'projects.problem.forbidden',
	last_section: 'projects.problem.lastSection',
	limit_reached: 'projects.problem.limitReached',
	maintenance_date_closed: 'maintenance.files.changed',
	name_taken: 'projects.problem.nameTaken',
	not_assignable: 'tasks.problem.notAssignable',
	not_found: 'projects.problem.notFound',
	project_archived: 'projects.problem.archived',
	section_not_empty: 'projects.problem.sectionNotEmpty',
	storage_off: 'tasks.problem.storageOff',
	upload_failed: 'tasks.problem.uploadFailed',
	usage_changed: 'projects.problem.usageChanged',
};

/**
 * The text for a refused request on the project pages.
 *
 * @param code - The code of the refusal.
 * @param t - The translator of the language shown.
 * @returns The text; every code without its own gets the general one.
 */
export function projectsProblemText(code: ApiErrorCode, t: Translator): string {
	return t(KEYS[code] ?? 'projects.problem.other', { fields: MAX_FIELDS, options: MAX_OPTIONS });
}
