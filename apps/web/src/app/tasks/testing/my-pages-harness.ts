/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { provideHttpClient } from '@angular/common/http';
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { API_PATHS, type MyTask, type ProjectListResponse } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { OverviewPage } from '#/pages/overview-page';
import { EXAMPLE_PROJECT, TASKS } from '#/projects/testing/example-project';
import { EXAMPLE_PROJECTS } from '#/projects/testing/fake-projects-api';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { MyTasksPage } from '#/tasks/my-tasks-page';
import { TaskRoute } from '#/tasks/task-route';
import { EXAMPLE_MY_TASKS } from '#/tasks/testing/example-my-tasks';
import { CHILD_ID, ERIKA, exampleDetail } from '#/tasks/testing/example-task';
import { settled } from '#/tasks/testing/settled';

/** The requests may cause further ones: the task, then its project and people. */
const ROUNDS = 3;

const PROJECT_URL = `${API_PATHS.projects}/${EXAMPLE_PROJECT.id}`;

/** The start page, "my tasks" and the task route with the real API classes; the spec is the server. */
class MyPages {
	public readonly session = new FakeSession(BOARD_ME);
	/** What the server has. */
	public tasks: readonly MyTask[] = EXAMPLE_MY_TASKS;
	public projects: ProjectListResponse = EXAMPLE_PROJECTS;
	public readonly http: HttpTestingController;
	private harness: RouterTestingHarness | null = null;

	public constructor() {
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideRouter([
					{ component: OverviewPage, path: '' },
					{ component: MyTasksPage, path: 'meine-aufgaben' },
					// A page that tells nothing of tasks.
					{ children: [], path: 'leer' },
					{
						children: [
							{ children: [], path: 'projekte/:id' },
							{ children: [], path: 'aufgaben/:id' },
						],
						component: TaskRoute,
						path: '',
					},
				]),
				{ provide: SessionStore, useValue: this.session },
				{ provide: SETTINGS_STORAGE, useValue: null },
			],
		});
		this.http = TestBed.inject(HttpTestingController);
	}

	public get host(): HTMLElement {
		const root: unknown = this.harness?.fixture.nativeElement;
		if (!(root instanceof HTMLElement)) throw new TypeError('No page is open.');
		return root;
	}

	public get url(): string {
		return TestBed.inject(Router).url;
	}

	/**
	 * Opens an address; the requests wait.
	 *
	 * @param address - The address.
	 */
	public async visit(address: string): Promise<void> {
		this.harness ??= await RouterTestingHarness.create();
		// In the document, so elements can have the focus.
		document.body.append(this.host);
		await this.harness.navigateByUrl(address);
		await this.turn();
	}

	public async open(address: string): Promise<void> {
		await this.visit(address);
		await this.answer();
	}

	/** Lets changes reach the page and the requests leave. */
	public async turn(): Promise<void> {
		await settled();
		TestBed.tick();
		await settled();
		TestBed.tick();
	}

	/** Answers every read that waits. */
	public async answer(): Promise<void> {
		const details = new Map([
			[TASKS.gutter, exampleDetail()],
			[
				CHILD_ID,
				exampleDetail({
					children: [],
					id: CHILD_ID,
					name: 'Laub entfernen',
					parentId: TASKS.gutter,
				}),
			],
			[TASKS.hedge, exampleDetail({ children: [], id: TASKS.hedge, name: 'Hecke schneiden' })],
		] as const);
		for (let round = 0; round < ROUNDS; round += 1) {
			// oxlint-disable-next-line eslint/no-await-in-loop -- one round after the other
			await this.turn();
			for (const request of this.lists()) request.flush({ tasks: this.tasks });
			this.flush(API_PATHS.projects, this.projects);
			this.flush(PROJECT_URL, EXAMPLE_PROJECT);
			this.flush(`${PROJECT_URL}/people`, { people: [ERIKA] });
			for (const [id, detail] of details) this.flush(`${API_PATHS.tasks}/${id}`, detail);
		}
		await TestBed.inject(ApplicationRef).whenStable();
	}

	/** @returns The waiting requests for "my tasks", whatever the filter. */
	public lists(): TestRequest[] {
		return this.http
			.match(({ url }) => url.startsWith(API_PATHS.myTasks))
			.filter((request) => !request.cancelled);
	}

	/** @returns The one change that waits. */
	public change(): TestRequest {
		return this.http.expectOne((request) => request.method !== 'GET');
	}

	public element(id: string): HTMLElement {
		const found = this.host.querySelector<HTMLElement>(`#${id}`);
		if (found === null) throw new Error(`The page has no ${id}.`);
		return found;
	}

	/**
	 * Focuses and clicks, as a person does.
	 *
	 * @param id - The element.
	 */
	public async click(id: string): Promise<void> {
		const target = this.element(id);
		target.focus();
		target.click();
		await this.turn();
	}

	private flush(url: string, body: object): void {
		// Reads only: a change stays for the spec to look at.
		const reads = this.http.match((request) => request.method === 'GET' && request.url === url);
		for (const request of reads) if (!request.cancelled) request.flush(body);
	}
}

const textOf = (element: Element | null | undefined): string =>
	element?.textContent.replaceAll(/\s+/gu, ' ').trim() ?? '';

export { MyPages, textOf };
