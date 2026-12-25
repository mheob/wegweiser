/* oxlint-disable typescript/prefer-readonly-parameter-types -- RxJS observables are mutable */
import { HttpClient, httpResource } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
	AnonymizeRequest,
	InvitationLinkResponse,
	InviteRequest,
	PersonListResponse,
	Role,
	SetRolesRequest,
} from '@wegweiser/shared';
import {
	API_PATHS,
	invitationLinkResponseSchema,
	personListResponseSchema,
} from '@wegweiser/shared';
import type { Observable } from 'rxjs';

import { type ApiResult, REQUEST_FAILED, sendRequest } from '#/api/api-result';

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

	/**
	 * Deletes the personal data of a deactivated person for good.
	 *
	 * @param id - The id of the person.
	 * @param reason - Why; it stays in the history.
	 * @returns Success, or the code of the refusal.
	 */
	public async anonymize(id: string, reason: string): Promise<ApiResult> {
		const body: AnonymizeRequest = { reason };
		return this.change(this.http.post(`${API_PATHS.users}/${id}/anonymize`, body));
	}

	public async reactivate(id: string): Promise<ApiResult<InvitationLinkResponse>> {
		return this.link(this.http.post(`${API_PATHS.users}/${id}/reactivate`, null));
	}

	/**
	 * A change without an answer body (204).
	 *
	 * @param request - The request.
	 * @returns Success, or the code of the refusal.
	 */
	private async change(request: Observable<unknown>): Promise<ApiResult> {
		const sent = await sendRequest(request);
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
		const sent = await sendRequest(request);
		if (!sent.ok) return sent;
		// The change took place even when the answer is unreadable: show the real state.
		this.people.reload();
		const parsed = invitationLinkResponseSchema.safeParse(sent.value);
		return parsed.success ? { ok: true, value: parsed.data } : REQUEST_FAILED;
	}
}
