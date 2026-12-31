/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types and the shared types are mutable */
import { provideHttpClient } from '@angular/common/http';
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest,
} from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { API_PATHS, type ProviderTask } from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { ProjectsApi } from '#/projects/projects-api';
import { TASKS } from '#/projects/testing/example-project';
import { ProviderTasksComponent } from '#/providers/provider-tasks';
import {
	EXAMPLE_PROVIDER,
	EXAMPLE_PROVIDER_TASKS,
	EXAMPLE_PROVIDERS,
} from '#/providers/testing/example-providers';
import { CHILD_ID } from '#/tasks/testing/example-task';
import { settled } from '#/tasks/testing/settled';

const URL = `${API_PATHS.providers}/${EXAMPLE_PROVIDER.id}/tasks`;
const FAILED = 'Die Aufgaben konnten nicht geladen werden.';
const LOADING = 'Die Aufgaben werden geladen.';
const NONE = 'Es gibt keine Aufgaben mit dieser Firma, die du sehen kannst.';

const textOf = (element: Element | null): string =>
	element?.textContent.replaceAll(/\s+/gu, ' ').trim() ?? '';

/** Lets changes reach the page and the requests leave. */
async function turn(): Promise<void> {
	await settled();
	TestBed.tick();
	await settled();
	TestBed.tick();
}

describe(ProviderTasksComponent, () => {
	let http: HttpTestingController;
	let session: FakeSession;
	let fixture: ComponentFixture<ProviderTasksComponent>;
	let host: HTMLElement;

	beforeEach(async () => {
		session = new FakeSession(BOARD_ME);
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideRouter([{ children: [], path: 'aufgaben/:id' }]),
				{ provide: SessionStore, useValue: session },
			],
		});
		http = TestBed.inject(HttpTestingController);
		fixture = TestBed.createComponent(ProviderTasksComponent);
		fixture.componentRef.setInput('providerId', EXAMPLE_PROVIDER.id);
		const root: unknown = fixture.nativeElement;
		assert(root instanceof HTMLElement);
		host = root;
		document.body.append(host);
		await turn();
	});

	afterEach(() => {
		document.body.replaceChildren();
	});

	const request = (): TestRequest => http.expectOne(URL);

	async function answer(tasks: ProviderTask[] = EXAMPLE_PROVIDER_TASKS): Promise<void> {
		request().flush({ tasks });
		await turn();
	}

	async function fail(): Promise<void> {
		request().error(new ProgressEvent('error'));
		await turn();
	}

	async function reload(tasks: ProviderTask[]): Promise<void> {
		TestBed.inject(ProjectsApi).reload();
		await turn();
		await answer(tasks);
	}

	/** @returns The names of the tasks by the heading of their group. */
	const groups = (): [string, string[]][] =>
		[...host.querySelectorAll('table')].map((table) => [
			textOf(host.querySelector(`#${table.getAttribute('aria-labelledby') ?? ''}`)),
			[...table.querySelectorAll('tbody th')].map((name) => textOf(name)),
		]);

	/**
	 * @param id - A task.
	 * @returns The texts of its cells.
	 */
	const row = (id: string): string[] =>
		[...host.querySelectorAll(`#task-row-${id} > *`)].map((cell) => textOf(cell));
	const link = (id: string): HTMLElement => {
		const found = host.querySelector<HTMLElement>(`#task-link-${id}`);
		assert(found, id);
		return found;
	};

	it('shows the open tasks, then the done ones, in the order of the server', async () => {
		expect(textOf(host.querySelector('[role="status"]'))).toBe(LOADING);

		await answer();

		expect(textOf(host)).not.toContain(LOADING);
		expect(groups()).toStrictEqual([
			['Offen', ['Dachrinne reinigen', 'Laub entfernen', 'Heizung entlüften']],
			['Erledigt', ['Rasen mähen', 'Hecke schneiden']],
		]);
	});

	it('leaves out the heading of a group without tasks', async () => {
		await answer(EXAMPLE_PROVIDER_TASKS.filter(({ completedAt }) => completedAt !== null));

		expect(groups()).toStrictEqual([['Erledigt', ['Rasen mähen', 'Hecke schneiden']]]);
	});

	it('shows project, parent and date, and marks what is overdue or in an archived project', async () => {
		await answer();

		expect(row(TASKS.gutter)).toStrictEqual([
			'Dachrinne reinigen',
			'Gartenpflege',
			'15.01.2000 Überfällig',
		]);
		expect(row(CHILD_ID)).toStrictEqual([
			'Laub entfernen',
			'Gartenpflege Unteraufgabe von „Dachrinne reinigen“',
			'01.02.2999',
		]);
		expect(row(TASKS.contractor)).toStrictEqual([
			'Heizung entlüften',
			'Winterdienst Archiviert',
			'Ohne Datum',
		]);
		// Done, so not overdue, although the day has passed.
		expect(row(TASKS.lawn)).toStrictEqual(['Rasen mähen', 'Gartenpflege', '01.02.2000']);
	});

	it('opens a task with the page of the provider as the one to return to', async () => {
		await answer();
		link(TASKS.gutter).click();
		await turn();
		const router = TestBed.inject(Router);

		expect(router.url).toBe(`/aufgaben/${TASKS.gutter}`);
		expect(router.lastSuccessfulNavigation()?.extras.state).toStrictEqual({
			from: `/dienstleister/${EXAMPLE_PROVIDER.id}`,
		});
	});

	it('says when there are none', async () => {
		await answer([]);

		expect(textOf(host)).toContain(NONE);
		expect(host.querySelector('table, [role="alert"]')).toBeNull();
	});

	it('does not show a late answer at another provider', async () => {
		const late = request();
		fixture.componentRef.setInput('providerId', EXAMPLE_PROVIDERS[0].id);
		await turn();

		// Nothing can come of it any more.
		expect(late.cancelled).toBe(true);
		expect(host.querySelector('table')).toBeNull();
		expect(textOf(host)).toContain(LOADING);

		http
			.expectOne(`${API_PATHS.providers}/${EXAMPLE_PROVIDERS[0].id}/tasks`)
			.flush({ tasks: EXAMPLE_PROVIDER_TASKS.slice(1, 2) });
		await turn();

		expect(groups()).toStrictEqual([['Offen', ['Laub entfernen']]]);
	});

	it('says that the load failed, and tries again on request', async () => {
		await fail();

		// Neither that they are loading nor that there are none.
		expect(textOf(host)).toBe(`Aufgaben Fehler${FAILED} Erneut laden`);

		const retry = host.querySelector('button');
		assert(retry);
		retry.focus();
		retry.click();
		await turn();
		await answer();

		expect(host.querySelector('[role="alert"]')).toBeNull();
		expect(groups()).toHaveLength(2);
		// The button is gone: the heading takes the focus.
		expect(document.activeElement?.id).toBe('provider-tasks-title');
	});

	it('loads again after a change of a task, and keeps list and focus until then', async () => {
		await answer();
		const before = link(CHILD_ID);
		before.focus();
		TestBed.inject(ProjectsApi).reload();
		await turn();

		expect(groups()).toHaveLength(2);

		const [gutter, child, ...others] = EXAMPLE_PROVIDER_TASKS;
		await answer([child, gutter, ...others]);

		expect(groups()[0][1]).toStrictEqual([
			'Laub entfernen',
			'Dachrinne reinigen',
			'Heizung entlüften',
		]);
		expect(document.activeElement).toBe(before);
	});

	it('moves the focus on when its task is gone', async () => {
		await answer();
		link(TASKS.gutter).focus();
		await reload(EXAMPLE_PROVIDER_TASKS.slice(1));

		expect(document.activeElement?.id).toBe(`task-link-${CHILD_ID}`);

		await reload([]);

		expect(document.activeElement?.id).toBe('provider-tasks-title');
	});

	it('shows no task any more after a load refused with 403', async () => {
		await answer();
		TestBed.inject(ProjectsApi).reload();
		await turn();
		request().flush({ error: 'forbidden' }, { status: 403, statusText: 'Forbidden' });
		await turn();

		expect(textOf(host.querySelector('[role="alert"]'))).toContain('Dafür fehlt dir das Recht.');
		expect(host.querySelector('table')).toBeNull();
	});

	it.each([
		{ me: { ...BOARD_ME, id: ADMIN_ME.id }, name: 'another account' },
		{ me: { ...ADMIN_ME, id: BOARD_ME.id }, name: 'a lost permission' },
		{ me: null, name: 'a sign-out' },
	])('shows no task any more after $name', async ({ me }) => {
		await answer();
		session.set(me);
		await turn();

		expect(host.querySelector('table')).toBeNull();
	});
});
