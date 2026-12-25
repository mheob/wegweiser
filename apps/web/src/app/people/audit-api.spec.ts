import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_PATHS } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { AuditApi } from '#/people/audit-api';
import { ANONYMIZED, INVITED, ROLES_CHANGED } from '#/people/testing/example-history';

const FIRST_PAGE = { entries: [ANONYMIZED, ROLES_CHANGED], nextBefore: ROLES_CHANGED.id };
const LAST_PAGE = { entries: [INVITED], nextBefore: null };
const OLDER = `${API_PATHS.auditPeople}?before=${ROLES_CHANGED.id}`;

describe(AuditApi, () => {
	let http: HttpTestingController;
	let api: AuditApi;

	/** Loads the first page. */
	async function load(): Promise<void> {
		const loading = api.load();
		http.expectOne(API_PATHS.auditPeople).flush(FIRST_PAGE);
		await loading;
	}

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()],
		});
		http = TestBed.inject(HttpTestingController);
		api = TestBed.inject(AuditApi);
	});

	afterEach(() => {
		http.verify();
	});

	it('parses a page', async () => {
		await load();

		expect(api.entries()).toStrictEqual([ANONYMIZED, ROLES_CHANGED]);
		expect(api.hasMore()).toBe(true);
	});

	it('loads more with before', async () => {
		await load();
		const loading = api.loadMore();
		http.expectOne(OLDER).flush(LAST_PAGE);

		await expect(loading).resolves.toStrictEqual({ ok: true, value: undefined });
		expect(api.entries()).toStrictEqual([ANONYMIZED, ROLES_CHANGED, INVITED]);
		expect(api.hasMore()).toBe(false);
	});

	it('keeps the entries when more cannot be loaded', async () => {
		await load();
		const loading = api.loadMore();
		http.expectOne(OLDER).flush({ error: 'forbidden' }, { status: 403, statusText: 'Forbidden' });

		await expect(loading).resolves.toStrictEqual({ error: 'forbidden', ok: false });
		expect(api.entries()).toHaveLength(2);
		expect(api.hasMore()).toBe(true);
	});

	it('starts again with the first page', async () => {
		await load();
		await load();

		expect(api.entries()).toHaveLength(2);
	});

	it('refuses a page that does not match the schema', async () => {
		const loading = api.load();
		http.expectOne(API_PATHS.auditPeople).flush({ entries: [{ id: 1 }], nextBefore: null });

		await expect(loading).resolves.toStrictEqual({ error: 'request_failed', ok: false });
	});
});
