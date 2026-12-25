/* oxlint-disable typescript/prefer-readonly-parameter-types -- RxJS observables are mutable */
import { HttpErrorResponse } from '@angular/common/http';
import type { ApiErrorCode } from '@wegweiser/shared';
import { API_ERROR_CODES, apiErrorSchema } from '@wegweiser/shared';
import type { Observable } from 'rxjs';
import { firstValueFrom } from 'rxjs';

/** The answer of a request: the value, or the code of the refusal. */
type ApiResult<T = void> =
	| { readonly ok: true; readonly value: T }
	| { readonly ok: false; readonly error: ApiErrorCode };

/** A request whose answer cannot be used. */
const REQUEST_FAILED: ApiResult<never> = { error: 'request_failed', ok: false };

/**
 * The code of a failed request: the one the API sent, or `request_failed` for everything else (no
 * connection, an answer that is not `{ error }`, a code this app does not know).
 *
 * @param failure - What the request threw.
 * @returns The code.
 */
function codeOf(failure: unknown): ApiErrorCode {
	if (failure instanceof HttpErrorResponse) {
		const body = apiErrorSchema.safeParse(failure.error);
		const code = body.success
			? API_ERROR_CODES.find((known) => known === body.data.error)
			: undefined;
		if (code !== undefined) return code;
	}
	return 'request_failed';
}

/**
 * Sends a request. The answer body may hold a secret: nothing here logs it.
 *
 * @param request - The request.
 * @returns The unchecked body, or the code of the failure.
 */
async function sendRequest(request: Observable<unknown>): Promise<ApiResult<unknown>> {
	try {
		return { ok: true, value: await firstValueFrom(request) };
	} catch (error) {
		return { error: codeOf(error), ok: false };
	}
}

export type { ApiResult };
export { REQUEST_FAILED, sendRequest };
