/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { API_PATHS } from '@wegweiser/shared';
import { assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { ProjectPage } from '#/projects/project-page';
import { ProjectsApi } from '#/projects/projects-api';
import { EXAMPLE_PROJECT, TASKS } from '#/projects/testing/example-project';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { settled } from '#/tasks/testing/settled';

const URL = `${API_PATHS.projects}/${EXAMPLE_PROJECT.id}`;

/** Waits until the resources have taken their answers. */
async function settle(): Promise<void> {
	await TestBed.inject(ApplicationRef).whenStable();
}

function reloadTimes(api: ProjectsApi, times: number): void {
	for (let done = 0; done < times; done += 1) api.reload();
}

/**
 * Whatever is still asked for the project fails; the list answers.
 *
 * @param http - The requests of the spec.
 */
function goOffline(http: HttpTestingController): void {
	for (const request of http.match(URL)) request.error(new ProgressEvent('error'));
	for (const request of http.match(API_PATHS.projects)) request.flush({ projects: [] });
}

describe(ProjectPage, () => {
	let http: HttpTestingController;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideRouter([{ component: ProjectPage, path: 'projekte/:id' }]),
				{ provide: SessionStore, useValue: new FakeSession(BOARD_ME) },
				{ provide: SETTINGS_STORAGE, useValue: null },
			],
		});
		http = TestBed.inject(HttpTestingController);
	});

	async function open(): Promise<HTMLElement> {
		const harness = await RouterTestingHarness.create();
		await harness.navigateByUrl(`/projekte/${EXAMPLE_PROJECT.id}`, ProjectPage);
		TestBed.tick();
		http.expectOne(API_PATHS.projects).flush({ projects: [] });
		const host = harness.routeNativeElement;
		assert(host);
		return host;
	}

	it('shows the project of the address with its tasks', async () => {
		const host = await open();
		http.expectOne(URL).flush(EXAMPLE_PROJECT);
		await settle();

		expect(host.querySelector('h1')?.textContent).toContain('Gartenpflege');
		expect(host.querySelectorAll('tbody tr')).toHaveLength(3);
	});

	it.each([
		{ level: 'write', links: 0 },
		{ level: 'delete', links: 1 },
	])('offers the settings $links times with $level', async ({ level, links }) => {
		const host = await open();
		http.expectOne(URL).flush({ ...EXAMPLE_PROJECT, level });
		await settle();

		expect(host.querySelectorAll(`a[href$="/einstellungen"]`)).toHaveLength(links);
	});

	it.each([404, 400])('shows the not-found page for %i', async (status) => {
		const host = await open();
		http.expectOne(URL).flush({ error: 'not_found' }, { status, statusText: 'No' });
		await settle();

		expect(host.querySelector('app-not-found-page')).not.toBeNull();
		expect(host.querySelector('app-task-list')).toBeNull();
	});

	it('shows a problem, not "not found", for any other failure', async () => {
		const host = await open();
		http.expectOne(URL).flush(null, { status: 500, statusText: 'Error' });
		await settle();

		expect(host.querySelector('[role="alert"]')).not.toBeNull();
		expect(host.querySelector('app-not-found-page')).toBeNull();
	});

	it('shows "not found" and no old data when the access is gone at the next load', async () => {
		const host = await open();
		http.expectOne(URL).flush(EXAMPLE_PROJECT);
		await settle();

		host.querySelector<HTMLInputElement>(`#task-check-${TASKS.gutter}`)?.click();
		http
			.expectOne(`${API_PATHS.tasks}/${TASKS.gutter}/complete`)
			.flush({ error: 'not_found' }, { status: 404, statusText: 'Not Found' });
		await settled();
		TestBed.tick();
		http.expectOne(URL).flush({ error: 'not_found' }, { status: 404, statusText: 'Not Found' });
		http.expectOne(API_PATHS.projects).flush({ projects: [] });
		await settle();

		expect(host.querySelector('app-not-found-page')).not.toBeNull();
		expect(host.textContent).not.toContain('Dachrinne');
	});

	it('keeps the project, the refusal and the typed name when offline, and can retry', async () => {
		const host = await open();
		http.expectOne(URL).flush(EXAMPLE_PROJECT);
		await settle();
		const input = host.querySelector<HTMLInputElement>('input.wg-input');
		assert(input);
		input.value = 'Laub rechen';
		input.form?.requestSubmit();
		await settled();
		http.expectOne(`${URL}/tasks`).error(new ProgressEvent('error'));
		await settled();
		TestBed.tick();
		http.expectOne(URL).error(new ProgressEvent('error'));
		http.expectOne(API_PATHS.projects).error(new ProgressEvent('error'));
		await settle();

		expect(host.querySelectorAll('tbody tr')).toHaveLength(3);
		expect(input.value).toBe('Laub rechen');
		expect(host.querySelectorAll('[role="alert"]')).toHaveLength(2);

		host.querySelector<HTMLButtonElement>('.project-retry')?.click();
		await settled();
		TestBed.tick();
		http.expectOne(URL).flush(EXAMPLE_PROJECT);
		http.expectOne(API_PATHS.projects).flush({ projects: [] });
		await settle();

		expect(host.querySelector('.project-retry')).toBeNull();
		expect(host.querySelectorAll('[role="alert"]')).toHaveLength(1);
	});

	it.each([
		{ early: 1, late: 0, moment: 'while the load that answers 404 is still on its way' },
		{ early: 0, late: 1, moment: 'after the 404 is shown' },
	])(
		'never brings a removed project back, with another reload $moment',
		async ({ early, late }) => {
			const host = await open();
			http.expectOne(URL).flush(EXAMPLE_PROJECT);
			await settle();
			const api = TestBed.inject(ProjectsApi);
			api.reload();
			TestBed.tick();
			const gone = http.expectOne(URL);
			http.expectOne(API_PATHS.projects).flush({ projects: [] });
			reloadTimes(api, early);
			gone.flush({ error: 'not_found' }, { status: 404, statusText: 'Not Found' });
			await settled();
			reloadTimes(api, late);
			TestBed.tick();
			goOffline(http);
			await settle();

			expect(host.textContent).not.toContain('Dachrinne');
			expect(host.querySelector('app-not-found-page')).not.toBeNull();
		},
	);
});
