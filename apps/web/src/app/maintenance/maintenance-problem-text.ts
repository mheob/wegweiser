import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import type { ApiErrorCode, MessageKey } from '@wegweiser/shared';

/** The refusals of the form: they say what became of the typed values. */
const FORM_KEYS: Readonly<Partial<Record<ApiErrorCode, MessageKey>>> = {
	forbidden: 'maintenance.form.forbidden',
	invalid_request: 'maintenance.form.invalid',
	maintenance_changed: 'maintenance.form.changed',
	maintenance_rhythm_fixed: 'maintenance.form.rhythmFixed',
	not_assignable: 'maintenance.form.notAssignable',
	not_found: 'maintenance.form.gone',
};

/**
 * @param code - The code of a refused save of the form.
 * @returns The key of its text; every code without its own gets the general one.
 */
function formProblem(code: ApiErrorCode): MessageKey {
	return FORM_KEYS[code] ?? 'maintenance.problem.other';
}

/**
 * @param error - What a load failed with, if it did.
 * @param allowed - Whether the person has the permission.
 * @returns The key of the text, or null when nothing is wrong.
 */
function loadProblem(error: Readonly<Error> | undefined, allowed: boolean): MessageKey | null {
	const refused: number = HttpStatusCode.Forbidden;
	if (!allowed || (error instanceof HttpErrorResponse && error.status === refused)) {
		return 'maintenance.problem.forbidden';
	}
	return error === undefined ? null : 'maintenance.problem.load';
}

/** What a refused action of an entry says on its page. */
const PAGE_KEYS: Readonly<Partial<Record<ApiErrorCode, MessageKey>>> = {
	forbidden: 'maintenance.problem.forbidden',
	maintenance_changed: 'maintenance.detail.changed',
	maintenance_date_closed: 'maintenance.detail.dateClosed',
	maintenance_logged: 'maintenance.detail.logged',
	maintenance_not_reversible: 'maintenance.detail.notReversible',
	not_found: 'maintenance.detail.gone',
};

/** What a refused form of an action says: it names what became of the typed values. */
const ACTION_KEYS: Readonly<Partial<Record<ApiErrorCode, MessageKey>>> = {
	forbidden: 'maintenance.dialog.forbidden',
	invalid_request: 'maintenance.dialog.invalid',
	maintenance_changed: 'maintenance.dialog.changed',
	maintenance_date_closed: 'maintenance.dialog.closed',
	not_found: 'maintenance.dialog.gone',
};

const actionProblem = (code: ApiErrorCode): MessageKey =>
	ACTION_KEYS[code] ?? 'maintenance.problem.other';

const pageProblem = (code: ApiErrorCode): MessageKey =>
	PAGE_KEYS[code] ?? 'maintenance.problem.other';

export { actionProblem, formProblem, loadProblem, pageProblem };
