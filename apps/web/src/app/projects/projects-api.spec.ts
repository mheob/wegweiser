/* oxlint-disable typescript/prefer-readonly-parameter-types -- the rows of the table are mutable */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, Component, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { SetRightsRequest } from '@wegweiser/shared';
import { API_PATHS } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { ProjectsApi } from '#/projects/projects-api';

const PROJECT_ID = '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11';
const SECTION_ID = '5d2f6a0c-8a3e-4b6e-8f0a-2b1c9d7e4f22';
const URL = `${API_PATHS.projects}/${PROJECT_ID}`;
const LIST = {
	projects: [
		{ archived: false, id: PROJECT_ID, level: 'manage', name: 'Treppenhaus', openTasks: 2 },
	],
};
const DETAIL = {
	archived: false,
	id: PROJECT_ID,
	level: 'manage',
	name: 'Treppenhaus',
	sections: [],
	tasks: [],
};

/** Runs the pending effects, so the resource sends its request. */
function start(): void {
	TestBed.tick();
}

/** Waits until the resource has taken the answer. */
async function settle(): Promise<void> {
	await TestBed.inject(ApplicationRef).whenStable();
}

/** A component that holds a project, as the project page does. */
@Component({ selector: 'app-project-owner', template: '' })
class ProjectOwner {
	public readonly project = inject(ProjectsApi).project(signal(PROJECT_ID));
}

describe(ProjectsApi, () => {
	let http: HttpTestingController;
	let api: ProjectsApi;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()],
		});
		http = TestBed.inject(HttpTestingController);
		api = TestBed.inject(ProjectsApi);
	});

	afterEach(() => {
		http.verify();
	});

	it('parses the list', async () => {
		start();
		http.expectOne(API_PATHS.projects).flush(LIST);
		await settle();

		expect(api.projects.value()?.projects[0]?.openTasks).toBe(2);
	});

	it('returns the id of a new project and reloads the list', async () => {
		start();
		http.expectOne(API_PATHS.projects).flush(LIST);
		await settle();

		const result = api.create({ name: 'Garten' });
		const request = http.expectOne(API_PATHS.projects);

		expect(request.request.method).toBe('POST');
		expect(request.request.body).toStrictEqual({ name: 'Garten' });

		request.flush({ id: PROJECT_ID }, { status: 201, statusText: 'Created' });

		await expect(result).resolves.toStrictEqual({ ok: true, value: { id: PROJECT_ID } });

		start();
		http.expectOne(API_PATHS.projects).flush(LIST);
	});

	it('returns the code of a refusal', async () => {
		const result = api.create({ name: 'Garten' });
		http
			.expectOne(API_PATHS.projects)
			.flush({ error: 'forbidden' }, { status: 403, statusText: 'Forbidden' });

		await expect(result).resolves.toStrictEqual({ error: 'forbidden', ok: false });
	});

	it('loads a project by id, follows the id and reloads it after a change', async () => {
		const id = signal(PROJECT_ID);
		const project = TestBed.runInInjectionContext(() => api.project(id));
		start();
		http.expectOne(API_PATHS.projects).flush(LIST);
		http.expectOne(URL).flush(DETAIL);
		await settle();

		expect(project.value()?.name).toBe('Treppenhaus');

		const result = api.rename(PROJECT_ID, 'Dach');
		const request = http.expectOne(URL);

		expect(request.request.method).toBe('PATCH');
		expect(request.request.body).toStrictEqual({ name: 'Dach' });

		request.flush(null, { status: 204, statusText: 'No Content' });

		await expect(result).resolves.toStrictEqual({ ok: true, value: undefined });

		start();
		http.expectOne(API_PATHS.projects).flush(LIST);
		http.expectOne(URL).flush({ ...DETAIL, name: 'Dach' });
		await settle();

		expect(project.value()?.name).toBe('Dach');

		id.set(SECTION_ID);
		start();
		http.expectOne(`${API_PATHS.projects}/${SECTION_ID}`).flush(DETAIL);
	});

	it('stops reloading a project once its owner is destroyed', async () => {
		const owner = TestBed.createComponent(ProjectOwner);
		start();
		http.expectOne(API_PATHS.projects).flush(LIST);
		http.expectOne(URL).flush(DETAIL);
		await settle();
		owner.destroy();

		api.reload();
		start();

		expect(http.match(URL)).toHaveLength(0);

		http.expectOne(API_PATHS.projects).flush(LIST);
	});

	const rights: SetRightsRequest = { people: [], roles: { board: 'delete' } };

	it.each([
		{
			body: { name: 'Dach' },
			call: async () => api.rename(PROJECT_ID, 'Dach'),
			method: 'PATCH',
			name: 'rename',
			url: URL,
		},
		{
			body: null,
			call: async () => api.archive(PROJECT_ID),
			method: 'POST',
			name: 'archive',
			url: `${URL}/archive`,
		},
		{
			body: null,
			call: async () => api.restore(PROJECT_ID),
			method: 'POST',
			name: 'restore',
			url: `${URL}/restore`,
		},
		{
			body: rights,
			call: async () => api.setRights(PROJECT_ID, rights),
			method: 'PUT',
			name: 'setRights',
			url: `${URL}/rights`,
		},
		{
			body: { index: 1 },
			call: async () => api.updateSection(SECTION_ID, { index: 1 }),
			method: 'PATCH',
			name: 'updateSection',
			url: `${API_PATHS.sections}/${SECTION_ID}`,
		},
		{
			body: { moveTo: null },
			call: async () => api.deleteSection(SECTION_ID, null),
			method: 'POST',
			name: 'deleteSection',
			url: `${API_PATHS.sections}/${SECTION_ID}/delete`,
		},
	])('sends $name', async ({ body, call, method, url }) => {
		const result = call();
		const request = http.expectOne(url);

		expect(request.request.method).toBe(method);
		expect(request.request.body).toStrictEqual(body);

		request.flush(null, { status: 204, statusText: 'No Content' });

		await expect(result).resolves.toStrictEqual({ ok: true, value: undefined });
	});

	it('returns the id of a new section', async () => {
		const result = api.createSection(PROJECT_ID, 'Abnahme');
		const request = http.expectOne(`${URL}/sections`);

		expect(request.request.body).toStrictEqual({ name: 'Abnahme' });

		request.flush({ id: SECTION_ID }, { status: 201, statusText: 'Created' });

		await expect(result).resolves.toStrictEqual({ ok: true, value: { id: SECTION_ID } });
	});

	it('rejects an answer that does not match the schema', async () => {
		const result = api.create({ name: 'Garten' });
		http.expectOne(API_PATHS.projects).flush({ id: 'no-uuid' });

		await expect(result).resolves.toStrictEqual({ error: 'request_failed', ok: false });
	});
});
