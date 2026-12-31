import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import type { ApiErrorCode, MessageKey } from '@wegweiser/shared';

/** The refusals of a page: the person sees no values of their own there. */
const PAGE_KEYS: Readonly<Partial<Record<ApiErrorCode, MessageKey>>> = {
	forbidden: 'providers.problem.forbidden',
	not_found: 'providers.problem.gone',
	provider_in_use: 'providers.problem.inUse',
};

/** The refusals of a form: they say what became of the typed values. */
const FORM_KEYS: Readonly<Partial<Record<ApiErrorCode, MessageKey>>> = {
	forbidden: 'providers.form.forbidden',
	invalid_request: 'providers.form.invalid',
	not_found: 'providers.form.gone',
	provider_changed: 'providers.form.changed',
};

/**
 * @param code - The code of a refused change on a page.
 * @param archived - Whether the provider is archived: then there is no use in offering that.
 * @returns The key of its text; every code without its own gets the general one.
 */
function pageProblem(code: ApiErrorCode, archived: boolean): MessageKey {
	if (code === 'provider_in_use' && archived) return 'providers.problem.inUseArchived';
	return PAGE_KEYS[code] ?? 'providers.problem.other';
}

/**
 * @param code - The code of a refused save of the form.
 * @returns The key of its text; every code without its own gets the general one.
 */
function formProblem(code: ApiErrorCode): MessageKey {
	return FORM_KEYS[code] ?? 'providers.problem.other';
}

const REFUSALS: ReadonlySet<number> = new Set([HttpStatusCode.Forbidden, HttpStatusCode.NotFound]);

/**
 * @param error - What a load failed with, if it did.
 * @returns Whether the API answered that the person may not see it, or that it is gone.
 */
function isRefusal(error: Readonly<Error> | undefined): boolean {
	return error instanceof HttpErrorResponse && REFUSALS.has(error.status);
}

/**
 * @param error - What a load failed with, if it did.
 * @param allowed - Whether the person has the permission.
 * @param failed - The key for every other failure.
 * @returns The key of the text, or null when nothing is wrong.
 */
function loadProblem(
	error: Readonly<Error> | undefined,
	allowed: boolean,
	failed: MessageKey,
): MessageKey | null {
	const refused: number = HttpStatusCode.Forbidden;
	if (!allowed || (error instanceof HttpErrorResponse && error.status === refused)) {
		return 'providers.problem.forbidden';
	}
	return error === undefined ? null : failed;
}

export { formProblem, isRefusal, loadProblem, pageProblem };
