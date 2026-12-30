/* oxlint-disable typescript/prefer-readonly-parameter-types -- test data is mutable */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_PATHS } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { ProjectsApi } from '#/projects/projects-api';
import { TasksApi } from '#/tasks/tasks-api';

const PROJECT_ID = '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11';
const SECTION_ID = '5d2f6a0c-8a3e-4b6e-8f0a-2b1c9d7e4f22';
const TASK_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const URL = `${API_PATHS.tasks}/${TASK_ID}`;
const NO_CONTENT = { status: 204, statusText: 'No Content' };

describe(TasksApi, () => {
	let http: HttpTestingController;
	let api: TasksApi;
	let reloads: number;

	beforeEach(() => {
		reloads = 0;
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				{ provide: SessionStore, useValue: new FakeSession(BOARD_ME) },
				{
					provide: ProjectsApi,
					useValue: {
						reload: () => {
							reloads += 1;
						},
					},
				},
			],
		});
		http = TestBed.inject(HttpTestingController);
		api = TestBed.inject(TasksApi);
	});

	afterEach(() => {
		http.verify();
	});

	it('creates a task in a section, answers its id and reloads', async () => {
		const result = api.create(PROJECT_ID, { name: 'Laub', sectionId: SECTION_ID });
		const request = http.expectOne(`${API_PATHS.projects}/${PROJECT_ID}/tasks`);

		expect(request.request.method).toBe('POST');
		expect(request.request.body).toStrictEqual({ name: 'Laub', sectionId: SECTION_ID });

		request.flush({ id: TASK_ID }, { status: 201, statusText: 'Created' });

		await expect(result).resolves.toStrictEqual({ ok: true, value: { id: TASK_ID } });
		expect(reloads).toBe(1);
	});

	it.each([
		{
			body: { body: { content: [], type: 'doc' } },
			call: async () => api.addComment(TASK_ID, { content: [], type: 'doc' }),
			method: 'POST',
			url: `${URL}/comments`,
		},
		{
			body: { body: { content: [], type: 'doc' } },
			call: async () => api.updateComment('c1', { content: [], type: 'doc' }),
			method: 'PATCH',
			url: `${API_PATHS.comments}/c1`,
		},
		{
			body: null,
			call: async () => api.deleteComment('c1'),
			method: 'DELETE',
			url: `${API_PATHS.comments}/c1`,
		},
	])('sends $method $url and reloads', async ({ body, call, method, url }) => {
		const result = call();
		const request = http.expectOne(url);

		expect(request.request.method).toBe(method);
		expect(request.request.body).toStrictEqual(body);

		request.flush(null, NO_CONTENT);

		await expect(result).resolves.toStrictEqual({ ok: true, value: undefined });
		expect(reloads).toBe(1);
	});

	it.each([
		{ body: null, call: async () => api.complete(TASK_ID), url: `${URL}/complete` },
		{ body: null, call: async () => api.reopen(TASK_ID), url: `${URL}/reopen` },
		{
			body: { index: 2, sectionId: SECTION_ID },
			call: async () => api.move(TASK_ID, { index: 2, sectionId: SECTION_ID }),
			url: `${URL}/move`,
		},
	])('sends $url and reloads', async ({ body, call, url }) => {
		const result = call();
		const request = http.expectOne(url);

		expect(request.request.method).toBe('POST');
		expect(request.request.body).toStrictEqual(body);

		request.flush(null, NO_CONTENT);

		await expect(result).resolves.toStrictEqual({ ok: true, value: undefined });
		expect(reloads).toBe(1);
	});

	it.each([
		{ body: { sectionId: SECTION_ID }, sectionId: SECTION_ID },
		{ body: {}, sectionId: null },
	])('duplicates a task with $body and answers the id of the copy', async ({ body, sectionId }) => {
		const result = api.duplicate(TASK_ID, sectionId);
		const request = http.expectOne(`${URL}/duplicate`);

		expect(request.request.method).toBe('POST');
		expect(request.request.body).toStrictEqual(body);

		request.flush({ id: PROJECT_ID }, { status: 201, statusText: 'Created' });

		await expect(result).resolves.toStrictEqual({ ok: true, value: { id: PROJECT_ID } });
		expect(reloads).toBe(1);
	});

	it('returns the code of a refusal and does not reload', async () => {
		const result = api.complete(TASK_ID);
		http
			.expectOne(`${URL}/complete`)
			.flush({ error: 'project_archived' }, { status: 409, statusText: 'Conflict' });

		await expect(result).resolves.toStrictEqual({ error: 'project_archived', ok: false });
		expect(reloads).toBe(0);
	});
});
