import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import type { AuditEntry, AuditListResponse } from '@wegweiser/shared';
import { API_PATHS, auditListResponseSchema } from '@wegweiser/shared';

import { type ApiResult, REQUEST_FAILED, sendRequest } from '#/api/api-result';

/** The history of the rights, newest first, page by page. */
@Injectable({ providedIn: 'root' })
export class AuditApi {
	private readonly http = inject(HttpClient);
	private readonly entriesState = signal<readonly AuditEntry[]>([]);
	private readonly nextBefore = signal<string | null>(null);

	public readonly entries = this.entriesState.asReadonly();
	public readonly hasMore = computed(() => this.nextBefore() !== null);

	/**
	 * Loads the newest entries and forgets the ones loaded before.
	 *
	 * @returns Success, or the code of the refusal.
	 */
	public async load(): Promise<ApiResult> {
		const page = await this.page(null);
		if (page.ok) this.show([], page.value);
		return page.ok ? { ok: true, value: undefined } : page;
	}

	/**
	 * Loads the entries before the oldest one shown. A failure keeps what is there.
	 *
	 * @returns Success, or the code of the refusal.
	 */
	public async loadMore(): Promise<ApiResult> {
		const page = await this.page(this.nextBefore());
		if (page.ok) this.show(this.entriesState(), page.value);
		return page.ok ? { ok: true, value: undefined } : page;
	}

	private async page(before: string | null): Promise<ApiResult<AuditListResponse>> {
		const params: Record<string, string> = before === null ? {} : { before };
		const sent = await sendRequest(this.http.get(API_PATHS.auditPeople, { params }));
		if (!sent.ok) return sent;
		const parsed = auditListResponseSchema.safeParse(sent.value);
		return parsed.success ? { ok: true, value: parsed.data } : REQUEST_FAILED;
	}

	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the schema type is mutable
	private show(kept: readonly AuditEntry[], page: AuditListResponse): void {
		this.entriesState.set([...kept, ...page.entries]);
		this.nextBefore.set(page.nextBefore);
	}
}
