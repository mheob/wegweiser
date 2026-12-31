/* oxlint-disable typescript/prefer-readonly-parameter-types -- the rows of the table are mutable */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import {
	ApplicationRef,
	Component,
	createEnvironmentInjector,
	EnvironmentInjector,
	inject,
	runInInjectionContext,
	signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ProviderInput } from '@wegweiser/shared';
import { API_PATHS } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { ProjectsApi } from '#/projects/projects-api';
import { ProvidersApi } from '#/providers/providers-api';
import {
	EXAMPLE_PROVIDER,
	EXAMPLE_PROVIDER_TASKS,
	EXAMPLE_PROVIDERS,
} from '#/providers/testing/example-providers';

const ID = EXAMPLE_PROVIDER.id;
const URL = `${API_PATHS.providers}/${ID}`;
const LIST = { providers: EXAMPLE_PROVIDERS };
const INPUT: ProviderInput = {
	address: null,
	company: 'Beispiel Sanitär',
	contacts: [],
	email: null,
	note: null,
	phone: null,
	trades: ['Sanitär'],
};
const HV_ME = { ...BOARD_ME, id: '7c9e6679-7425-40de-944b-e07fc1f90ae7' };
const FORBIDDEN = { status: 403, statusText: 'Forbidden' };
const NO_CONTENT = { status: 204, statusText: 'No Content' };

/** Runs the pending effects, so the resources send their requests. */
function start(): void {
	TestBed.tick();
}

/** Waits until the resources have taken the answers. */
async function settle(): Promise<void> {
	await TestBed.inject(ApplicationRef).whenStable();
}

/** A component that holds a provider, as its page does. */
@Component({ selector: 'app-provider-owner', template: '' })
class ProviderOwner {
	public readonly provider = inject(ProvidersApi).provider(signal(ID));
}

describe(ProvidersApi, () => {
	let http: HttpTestingController;
	let api: ProvidersApi;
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
		api = TestBed.inject(ProvidersApi);
	});

	afterEach(() => {
		http.verify();
	});

	/** @returns A loaded provider; the list is loaded too. */
	async function loadBoth(): Promise<ProviderOwner['provider']> {
		const { provider } = TestBed.createComponent(ProviderOwner).componentInstance;
		start();
		http.expectOne(API_PATHS.providers).flush(LIST);
		http.expectOne(URL).flush(EXAMPLE_PROVIDER);
		await settle();
		return provider;
	}

	it('loads the list and one provider', async () => {
		const provider = await loadBoth();

		expect(api.providers.value()).toStrictEqual(LIST);
		expect(provider.value()?.company).toBe('Müller Wärme GmbH');
	});

	it('refuses an answer that does not match the schema', async () => {
		start();
		http.expectOne(API_PATHS.providers).flush({ providers: [{ company: 'Ohne Kennung' }] });
		await settle();

		expect(api.providers.hasValue()).toBe(false);
		expect(api.providers.error()).toBeDefined();
	});

	it('returns the id of a new provider and loads the list again', async () => {
		start();
		http.expectOne(API_PATHS.providers).flush(LIST);
		await settle();

		const result = api.create(INPUT);
		const request = http.expectOne(API_PATHS.providers);

		expect(request.request.method).toBe('POST');
		expect(request.request.body).toStrictEqual(INPUT);

		request.flush({ id: ID }, { status: 201, statusText: 'Created' });

		await expect(result).resolves.toStrictEqual({ ok: true, value: { id: ID } });

		start();
		http.expectOne(API_PATHS.providers).flush(LIST);
	});

	it('loads the list again when the answer of a creation is lost', async () => {
		await loadBoth();
		const lost = api.create(INPUT);
		http.expectOne(API_PATHS.providers).error(new ProgressEvent('error'));

		await expect(lost).resolves.toStrictEqual({ error: 'request_failed', ok: false });

		start();
		http.expectOne(API_PATHS.providers).flush(LIST);
		http.expectOne(URL).flush(EXAMPLE_PROVIDER);
	});

	it('loads nothing again after a creation that was refused', async () => {
		await loadBoth();
		const refused = api.create(INPUT);
		http
			.expectOne(API_PATHS.providers)
			.flush({ error: 'invalid_request' }, { status: 400, statusText: 'Bad Request' });

		await expect(refused).resolves.toStrictEqual({ error: 'invalid_request', ok: false });

		start();

		expect(http.match(() => true)).toHaveLength(0);
	});

	it.each([
		{
			body: { ...INPUT, revision: 2 },
			call: async () => api.update(ID, { ...INPUT, revision: 2 }),
			method: 'PUT',
			name: 'update',
			url: URL,
		},
		{
			body: null,
			call: async () => api.archive(ID),
			method: 'POST',
			name: 'archive',
			url: `${URL}/archive`,
		},
		{
			body: null,
			call: async () => api.restore(ID),
			method: 'POST',
			name: 'restore',
			url: `${URL}/restore`,
		},
		{ body: null, call: async () => api.remove(ID), method: 'DELETE', name: 'remove', url: URL },
	])('sends $name and loads everything open again', async ({ body, call, method, url }) => {
		await loadBoth();

		const result = call();
		const request = http.expectOne(url);

		expect(request.request.method).toBe(method);
		expect(request.request.body).toStrictEqual(body);

		request.flush(null, NO_CONTENT);

		await expect(result).resolves.toStrictEqual({ ok: true, value: undefined });

		start();
		http.expectOne(API_PATHS.providers).flush(LIST);
		http.expectOne(URL).flush(EXAMPLE_PROVIDER);
	});

	it('reads the latest state of a provider beside what is loaded', async () => {
		const provider = await loadBoth();
		const result = api.latest(ID);
		const theirs = { ...EXAMPLE_PROVIDER, revision: 2 };
		http.expectOne(URL).flush(theirs);

		await expect(result).resolves.toStrictEqual({ ok: true, value: theirs });
		expect(provider.value()?.revision).toBe(1);
	});

	it('gives no latest state that does not match the schema, or that is refused', async () => {
		const provider = await loadBoth();
		const broken = api.latest(ID);
		http.expectOne(URL).flush({ company: 'Ohne Kennung' });

		await expect(broken).resolves.toStrictEqual({ error: 'request_failed', ok: false });

		const refused = api.latest(ID);
		http.expectOne(URL).flush({ error: 'forbidden' }, FORBIDDEN);

		await expect(refused).resolves.toStrictEqual({ error: 'forbidden', ok: false });
		expect(provider.hasValue()).toBe(false);

		start();
		http.expectOne(API_PATHS.providers).flush({ error: 'forbidden' }, FORBIDDEN);
		http.expectOne(URL).flush({ error: 'forbidden' }, FORBIDDEN);
	});

	it('returns the code of a refusal and loads nothing again', async () => {
		await loadBoth();
		const result = api.archive(ID);
		http
			.expectOne(`${URL}/archive`)
			.flush({ error: 'not_found' }, { status: 404, statusText: 'Not Found' });

		await expect(result).resolves.toStrictEqual({ error: 'not_found', ok: false });

		start();

		expect(http.match(() => true)).toHaveLength(0);
	});

	it('does not ask again for a provider that is gone', async () => {
		const { provider } = TestBed.createComponent(ProviderOwner).componentInstance;
		start();
		http.expectOne(API_PATHS.providers).flush(LIST);
		http.expectOne(URL).flush({ error: 'not_found' }, { status: 404, statusText: 'Not Found' });
		await settle();

		api.reload();
		start();

		expect(http.match(URL)).toHaveLength(0);
		expect(provider.hasValue()).toBe(false);

		http.expectOne(API_PATHS.providers).flush(LIST);
	});

	it('stops loading a provider again once its owner is destroyed', async () => {
		const owner = TestBed.createComponent(ProviderOwner);
		start();
		http.expectOne(API_PATHS.providers).flush(LIST);
		http.expectOne(URL).flush(EXAMPLE_PROVIDER);
		await settle();
		owner.destroy();

		api.reload();
		start();

		expect(http.match(URL)).toHaveLength(0);

		http.expectOne(API_PATHS.providers).flush(LIST);
	});

	it('holds nothing any more once a load is refused with 403', async () => {
		const provider = await loadBoth();

		api.reload();
		start();
		http.expectOne(API_PATHS.providers).flush({ error: 'forbidden' }, FORBIDDEN);
		http.expectOne(URL).flush({ error: 'forbidden' }, FORBIDDEN);
		await settle();

		expect(api.providers.hasValue()).toBe(false);
		expect(provider.hasValue()).toBe(false);
	});

	it('asks again after a change refused with 403, so that nothing stays', async () => {
		const provider = await loadBoth();
		const result = api.archive(ID);
		http.expectOne(`${URL}/archive`).flush({ error: 'forbidden' }, FORBIDDEN);

		await expect(result).resolves.toStrictEqual({ error: 'forbidden', ok: false });

		// At once, not only when the loads that follow have answered.
		expect(api.providers.hasValue()).toBe(false);
		expect(provider.hasValue()).toBe(false);

		start();
		http.expectOne(API_PATHS.providers).flush({ error: 'forbidden' }, FORBIDDEN);
		http.expectOne(URL).flush({ error: 'forbidden' }, FORBIDDEN);
		await settle();

		expect(api.providers.hasValue()).toBe(false);
		expect(provider.hasValue()).toBe(false);
	});

	it('drops everything when the account changes, and asks nothing while signed out', async () => {
		const provider = await loadBoth();

		// Straight from one account to another, without a signed-out moment in between.
		session.set(HV_ME);
		start();

		expect(api.providers.value()).toBeUndefined();
		expect(provider.value()).toBeUndefined();

		http.expectOne(API_PATHS.providers).flush(LIST);
		http.expectOne(URL).flush(EXAMPLE_PROVIDER);
		await settle();

		session.set(null);
		start();

		expect(api.providers.value()).toBeUndefined();
		expect(provider.value()).toBeUndefined();
	});

	it('drops everything when the person loses the permission', async () => {
		const provider = await loadBoth();

		session.set({ ...ADMIN_ME, id: BOARD_ME.id });
		start();

		expect(api.providers.value()).toBeUndefined();
		expect(provider.value()).toBeUndefined();
	});

	it('keeps what it holds when the same person is loaded again', async () => {
		await loadBoth();

		session.set({ ...BOARD_ME });
		start();

		expect(api.providers.hasValue()).toBe(true);
	});

	describe('the tasks of a provider', () => {
		const TASKS_URL = `${URL}/tasks`;
		const TASKS = { tasks: EXAMPLE_PROVIDER_TASKS };
		let owner: EnvironmentInjector;
		let tasks: ReturnType<ProvidersApi['tasks']>;

		/** @param body - What the server answers for the tasks. */
		async function answer(body: object): Promise<void> {
			start();
			http.expectOne(TASKS_URL).flush(body);
			for (const request of http.match(API_PATHS.providers)) request.flush(LIST);
			for (const request of http.match(API_PATHS.projects)) request.flush({ projects: [] });
			await settle();
		}

		beforeEach(async () => {
			owner = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
			// oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- an environment injector is an injector
			tasks = runInInjectionContext(owner, () => api.tasks(signal(ID)));
			await answer(TASKS);
		});

		it('are loaded, and again after a change of a provider or a task', async () => {
			expect(tasks.value()).toStrictEqual(TASKS);

			api.reload();
			await answer({ tasks: [] });

			expect(tasks.value()).toStrictEqual({ tasks: [] });

			TestBed.inject(ProjectsApi).reload();
			await answer(TASKS);

			expect(tasks.value()).toStrictEqual(TASKS);
		});

		it('are gone at once after a change refused with 403', async () => {
			const result = api.archive(ID);
			http.expectOne(`${URL}/archive`).flush({ error: 'forbidden' }, FORBIDDEN);
			await result;

			expect(tasks.value()).toBeUndefined();

			start();
			http.expectOne(API_PATHS.providers).flush({ error: 'forbidden' }, FORBIDDEN);
			http.expectOne(TASKS_URL).flush({ error: 'forbidden' }, FORBIDDEN);
		});

		it('belong to the account and its permission', async () => {
			session.set(HV_ME);
			start();

			expect(tasks.value()).toBeUndefined();

			await answer(TASKS);
			session.set({ ...ADMIN_ME, id: HV_ME.id });
			start();

			expect(tasks.value()).toBeUndefined();
		});

		it('are not loaded again once their owner is destroyed', () => {
			owner.destroy();
			api.reload();
			TestBed.inject(ProjectsApi).reload();
			start();

			expect(http.match(TASKS_URL)).toHaveLength(0);

			http.expectOne(API_PATHS.providers).flush(LIST);
			http.expectOne(API_PATHS.projects);
		});
	});
});
