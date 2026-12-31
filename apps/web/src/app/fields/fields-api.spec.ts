/* oxlint-disable typescript/prefer-readonly-parameter-types -- the rows of the table are mutable */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { API_PATHS } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import type { ApiResult } from '#/api/api-result';
import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { FieldsApi } from '#/fields/fields-api';
import { EXAMPLE_FIELDS, FIELDS, OPTIONS } from '#/fields/testing/example-fields';
import { EXAMPLE_PROJECT, TASKS } from '#/projects/testing/example-project';

const PROJECT = `${API_PATHS.projects}/${EXAMPLE_PROJECT.id}`;
const URL = `${PROJECT}/fields`;

interface Change {
	readonly body: object;
	readonly call: (api: FieldsApi) => Promise<ApiResult>;
	readonly method: string;
	readonly name: string;
	readonly url: string;
}

const CHANGES: readonly Change[] = [
	{
		body: { name: 'Kosten', type: 'amount' },
		call: async (api) => api.create(EXAMPLE_PROJECT.id, { name: 'Kosten', type: 'amount' }),
		method: 'POST',
		name: 'create',
		url: URL,
	},
	{
		body: { index: 2 },
		call: async (api) => api.update(FIELDS.cost, { index: 2 }),
		method: 'PATCH',
		name: 'update',
		url: `${API_PATHS.fields}/${FIELDS.cost}`,
	},
	{
		body: { used: 4 },
		call: async (api) => api.remove(FIELDS.cost, 4),
		method: 'DELETE',
		name: 'remove',
		url: `${API_PATHS.fields}/${FIELDS.cost}`,
	},
	{
		body: { name: 'Garten' },
		call: async (api) => api.createOption(FIELDS.place, 'Garten'),
		method: 'POST',
		name: 'createOption',
		url: `${API_PATHS.fields}/${FIELDS.place}/options`,
	},
	{
		body: { name: 'Speicher' },
		call: async (api) => api.updateOption(OPTIONS.attic, { name: 'Speicher' }),
		method: 'PATCH',
		name: 'updateOption',
		url: `${API_PATHS.fieldOptions}/${OPTIONS.attic}`,
	},
	{
		body: { used: 0 },
		call: async (api) => api.removeOption(OPTIONS.attic, 0),
		method: 'DELETE',
		name: 'removeOption',
		url: `${API_PATHS.fieldOptions}/${OPTIONS.attic}`,
	},
	{
		body: { type: 'amount', value: 12_345 },
		call: async (api) => api.setValue(TASKS.gutter, FIELDS.cost, { type: 'amount', value: 12_345 }),
		method: 'PUT',
		name: 'setValue',
		url: `${API_PATHS.tasks}/${TASKS.gutter}/fields/${FIELDS.cost}`,
	},
];

describe(FieldsApi, () => {
	let http: HttpTestingController;
	let api: FieldsApi;
	let session: FakeSession;

	beforeEach(() => {
		session = new FakeSession(BOARD_ME);
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				{ provide: SessionStore, useValue: session },
			],
		});
		http = TestBed.inject(HttpTestingController);
		api = TestBed.inject(FieldsApi);
	});

	afterEach(() => {
		http.verify();
	});

	function answerList(): void {
		TestBed.tick();
		http.expectOne(API_PATHS.projects).flush({ projects: [] });
	}

	it('loads the fields of a project and drops them with the account', async () => {
		const fields = TestBed.runInInjectionContext(() => api.fields(signal(EXAMPLE_PROJECT.id)));
		answerList();
		http.expectOne(URL).flush({ fields: EXAMPLE_FIELDS });
		await TestBed.inject(ApplicationRef).whenStable();

		expect(fields.value()?.fields).toStrictEqual(EXAMPLE_FIELDS);

		session.set(ADMIN_ME);
		answerList();

		expect(fields.hasValue()).toBe(false);

		http.expectOne(URL).flush({ fields: [] });
	});

	it('asks for the companies to choose from only where a project is given', async () => {
		const projectId = signal<string | null>(null);
		const names = TestBed.runInInjectionContext(() => api.providerNames(projectId));
		answerList();
		http.expectNone(`${PROJECT}/provider-names`);

		projectId.set(EXAMPLE_PROJECT.id);
		TestBed.tick();
		const providers = [{ company: 'Beispiel Dachbau', id: FIELDS.company }];
		http.expectOne(`${PROJECT}/provider-names`).flush({ providers });
		await TestBed.inject(ApplicationRef).whenStable();

		expect(names.value()).toStrictEqual({ providers });
	});

	it('reads the fields as they are now, checked against the schema', async () => {
		answerList();
		const read = api.latest(EXAMPLE_PROJECT.id);
		http.expectOne(URL).flush({ fields: EXAMPLE_FIELDS });

		await expect(read).resolves.toStrictEqual({ ok: true, value: EXAMPLE_FIELDS });

		const unreadable = api.latest(EXAMPLE_PROJECT.id);
		http.expectOne(URL).flush({ fields: [{}] });

		await expect(unreadable).resolves.toStrictEqual({ error: 'request_failed', ok: false });
	});

	it.each(CHANGES)('sends $name and loads projects and tasks again', async (change) => {
		answerList();
		await TestBed.inject(ApplicationRef).whenStable();
		const result = change.call(api);
		const request = http.expectOne(change.url);

		expect(request.request.method).toBe(change.method);
		expect(request.request.body).toStrictEqual(change.body);

		request.flush(null, { status: 204, statusText: 'No Content' });

		await expect(result).resolves.toStrictEqual({ ok: true, value: undefined });

		answerList();
	});

	it('returns the code of a refusal and loads nothing', async () => {
		answerList();
		await TestBed.inject(ApplicationRef).whenStable();
		const result = api.remove(FIELDS.cost, 1);
		http
			.expectOne(`${API_PATHS.fields}/${FIELDS.cost}`)
			.flush({ error: 'usage_changed' }, { status: 409, statusText: 'Conflict' });

		await expect(result).resolves.toStrictEqual({ error: 'usage_changed', ok: false });

		TestBed.tick();
		http.expectNone(API_PATHS.projects);
	});
});
