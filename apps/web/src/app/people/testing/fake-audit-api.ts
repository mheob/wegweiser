/* oxlint-disable typescript/prefer-readonly-parameter-types -- a story's doubles are mutable */
import { computed, signal } from '@angular/core';
import type { AuditEntry } from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { AuditApi } from '#/people/audit-api';

const FAILED: ApiResult = { error: 'request_failed', ok: false };
const OK: ApiResult = { ok: true, value: undefined };

/** A page of the history, or a failed request. */
type HistoryPageAnswer = readonly AuditEntry[] | 'failed';

/** A stand-in for `AuditApi`: it hands out the pages in order, without a request. */
class FakeAuditApi {
	private readonly shown = signal<readonly AuditEntry[]>([]);
	private readonly next = signal(0);

	public readonly entries = this.shown.asReadonly();
	public readonly hasMore = computed(() => this.next() < this.pages.length);

	public constructor(private readonly pages: readonly HistoryPageAnswer[]) {
		// Nothing else to set up: the double only holds the pages.
	}

	public async load(): Promise<ApiResult> {
		return this.loadMore();
	}

	public async loadMore(): Promise<ApiResult> {
		await Promise.resolve();
		const page = this.pages[this.next()] ?? [];
		if (page === 'failed') return FAILED;
		this.next.update((index) => index + 1);
		this.shown.update((entries) => [...entries, ...page]);
		return OK;
	}
}

/**
 * @param pages - The pages the history hands out, in order.
 * @returns A provider that makes a new double each time the page is created.
 */
function provideHistory(...pages: readonly HistoryPageAnswer[]): {
	provide: typeof AuditApi;
	useFactory: () => FakeAuditApi;
} {
	return { provide: AuditApi, useFactory: () => new FakeAuditApi(pages) };
}

export type { HistoryPageAnswer };
export { provideHistory };
