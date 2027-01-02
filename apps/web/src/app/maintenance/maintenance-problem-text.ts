import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import type { ApiErrorCode, MessageKey } from '@wegweiser/shared';

/** The refusals of the form: they say what became of the typed values. */
const FORM_KEYS: Readonly<Partial<Record<ApiErrorCode, MessageKey>>> = {
	forbidden: 'maintenance.form.forbidden',
	invalid_request: 'maintenance.form.invalid',
	maintenance_changed: 'maintenance.form.changed',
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

export { formProblem, loadProblem };
