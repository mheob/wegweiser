/* oxlint-disable typescript/prefer-readonly-parameter-types -- RxJS observables are mutable */
import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
	ApiErrorCode,
	InvitationLinkResponse,
	InviteRequest,
	PersonListResponse,
	Role,
	SetRolesRequest,
} from '@wegweiser/shared';
import {
	API_ERROR_CODES,
	API_PATHS,
	apiErrorSchema,
	invitationLinkResponseSchema,
	personListResponseSchema,
} from '@wegweiser/shared';
import type { Observable } from 'rxjs';
import { firstValueFrom } from 'rxjs';

const FAILED: ApiResult<never> = { error: 'request_failed', ok: false };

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

/** The answer of a change: the value, or the code of the refusal. */
export type ApiResult<T = void> =
	| { readonly ok: true; readonly value: T }
	| { readonly ok: false; readonly error: ApiErrorCode };

/**
 * The people of the WEG for the administration page: the list, and the changes an admin makes. Every
 * answer is checked against its schema. A successful change loads the list again.
 */
@Injectable({ providedIn: 'root' })
export class PeopleApi {
	private readonly http = inject(HttpClient);

	public readonly people = httpResource<PersonListResponse>(() => API_PATHS.users, {
		parse: (body) => personListResponseSchema.parse(body),
	});

	public async invite(input: Readonly<InviteRequest>): Promise<ApiResult<InvitationLinkResponse>> {
		return this.link(this.http.post(API_PATHS.users, input));
	}

	public async setRoles(id: string, roles: readonly Role[]): Promise<ApiResult> {
		const body: SetRolesRequest = { roles: [...roles] };
		return this.change(this.http.put(`${API_PATHS.users}/${id}/roles`, body));
	}

	public async reset(id: string): Promise<ApiResult<InvitationLinkResponse>> {
		return this.link(this.http.post(`${API_PATHS.users}/${id}/reset`, null));
	}

	public async deactivate(id: string): Promise<ApiResult> {
		return this.change(this.http.post(`${API_PATHS.users}/${id}/deactivate`, null));
	}

	public async reactivate(id: string): Promise<ApiResult<InvitationLinkResponse>> {
		return this.link(this.http.post(`${API_PATHS.users}/${id}/reactivate`, null));
	}

	/**
	 * Sends the request. The answer body may hold a secret: nothing here logs it.
	 *
	 * @param request - The request.
	 * @returns The body, or the code of the failure.
	 */
	private async send(request: Observable<unknown>): Promise<ApiResult<unknown>> {
		try {
			return { ok: true, value: await firstValueFrom(request) };
		} catch (error) {
			return { error: codeOf(error), ok: false };
		}
	}

	/**
	 * A change without an answer body (204).
	 *
	 * @param request - The request.
	 * @returns Success, or the code of the refusal.
	 */
	private async change(request: Observable<unknown>): Promise<ApiResult> {
		const sent = await this.send(request);
		if (!sent.ok) return sent;
		this.people.reload();
		return { ok: true, value: undefined };
	}

	/**
	 * A change that answers with a link.
	 *
	 * @param request - The request.
	 * @returns The link, or the code of the refusal.
	 */
	private async link(request: Observable<unknown>): Promise<ApiResult<InvitationLinkResponse>> {
		const sent = await this.send(request);
		if (!sent.ok) return sent;
		// The change took place even when the answer is unreadable: show the real state.
		this.people.reload();
		const parsed = invitationLinkResponseSchema.safeParse(sent.value);
		return parsed.success ? { ok: true, value: parsed.data } : FAILED;
	}
}
