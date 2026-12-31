/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types and the shared types are mutable */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { API_PATHS, type Provider, type ProviderTask } from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { TASKS } from '#/projects/testing/example-project';
import { ProviderNotice } from '#/providers/provider-notice';
import { ProviderPage } from '#/providers/provider-page';
import { ProvidersApi } from '#/providers/providers-api';
import {
	EXAMPLE_PROVIDER,
	EXAMPLE_PROVIDER_TASKS,
	EXAMPLE_PROVIDERS,
} from '#/providers/testing/example-providers';
import { LostSaves } from '#/tasks/lost-saves';
import { TaskReturn } from '#/tasks/task-origin';
import { settled } from '#/tasks/testing/settled';

const ID = '11111111-0000-4000-8000-000000000003';
const URL = `${API_PATHS.providers}/${ID}`;
const TASKS_URL = `${URL}/tasks`;
const NO_CONTENT = { status: 204, statusText: 'No Content' };
const FORBIDDEN = { status: 403, statusText: 'Forbidden' };
const NOT_FOUND = { status: 404, statusText: 'Not Found' };
const CONFLICT = { status: 409, statusText: 'Conflict' };

const MUELLER = EXAMPLE_PROVIDER;
const LOADING = 'Der aktuelle Stand wird geladen.';
const EMPTY = { address: null, contacts: [], email: null, note: null, phone: null };

@Component({ selector: 'app-stub', template: '' })
class Stub {}

/* The test DOM has no modal dialogs. */
function showModal(this: HTMLDialogElement): void {
	this.open = true;
}

function close(this: HTMLDialogElement): void {
	if (!this.open) return;
	this.open = false;
	this.dispatchEvent(new Event('close'));
}

/** Lets changes reach the page and the requests leave. */
async function turn(): Promise<void> {
	await settled();
	TestBed.tick();
	await settled();
	TestBed.tick();
}

/** Opens another page, as a click in the sidebar does. */
async function leave(): Promise<void> {
	await TestBed.inject(Router).navigateByUrl('/aufgaben');
	await turn();
}

const textOf = (element: Element | null): string =>
	element?.textContent.replaceAll(/\s+/gu, ' ').trim() ?? '';

const isChange = ({ method }: { readonly method: string }): boolean => method !== 'GET';

const TYPED = 'Deine Eingabe: Rinne';

/** A task that was opened here was closed, and its last save was refused. */
function loseSave(): void {
	TestBed.inject(LostSaves).add({
		account: BOARD_ME.id,
		code: 'forbidden',
		field: 'Name',
		name: 'Dachrinne reinigen',
		text: 'Rinne',
	});
}

describe(ProviderPage, () => {
	let http: HttpTestingController;
	let session: FakeSession;
	let host: HTMLElement;

	beforeEach(() => {
		HTMLDialogElement.prototype.showModal = showModal;
		HTMLDialogElement.prototype.close = close;
		session = new FakeSession(BOARD_ME);
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideRouter([
					{ component: ProviderPage, path: 'dienstleister/:id' },
					{ component: Stub, path: 'dienstleister' },
					{ component: Stub, path: 'aufgaben' },
				]),
				{ provide: SessionStore, useValue: session },
			],
		});
		http = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		document.body.replaceChildren();
	});

	/**
	 * Answers the reads that wait. Those of the tasks leave once the provider is there.
	 *
	 * @param provider - The provider.
	 * @param tasks - Its tasks.
	 */
	async function answer(
		provider: Provider = MUELLER,
		tasks: ProviderTask[] = EXAMPLE_PROVIDER_TASKS,
	): Promise<void> {
		await turn();
		for (const request of http.match(({ method, url }) => method === 'GET' && url === URL)) {
			if (!request.cancelled) request.flush(provider);
		}
		for (const request of http.match(
			({ method, url }) => method === 'GET' && url === API_PATHS.providers,
		)) {
			if (!request.cancelled) request.flush({ providers: EXAMPLE_PROVIDERS });
		}
		await turn();
		for (const request of http.match(TASKS_URL)) {
			if (!request.cancelled) request.flush({ tasks });
		}
		await turn();
	}

	async function open(info?: unknown): Promise<void> {
		const harness = await RouterTestingHarness.create('/dienstleister');
		const root: unknown = harness.fixture.nativeElement;
		assert(root instanceof HTMLElement);
		document.body.append(root);
		host = root;
		await TestBed.inject(Router).navigate(['/dienstleister', ID], { info });
		await turn();
	}

	async function show(provider: Provider = MUELLER): Promise<void> {
		await open();
		await answer(provider);
	}

	async function click(selector: string): Promise<void> {
		const element = host.querySelector<HTMLElement>(selector);
		assert(element, selector);
		element.click();
		await turn();
	}

	async function type(selector: string, value: string): Promise<void> {
		const field = host.querySelector(selector);
		assert(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement, selector);
		field.value = value;
		field.dispatchEvent(new Event('input'));
		await turn();
	}

	async function save(): Promise<void> {
		host.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
		await turn();
	}

	/**
	 * Refuses the change that waits, and every load after it.
	 *
	 * @param code - The code of the refusal.
	 * @param answered - Its status.
	 */
	async function refuse(code: string, answered: typeof FORBIDDEN): Promise<void> {
		http.expectOne((candidate) => isChange(candidate)).flush({ error: code }, answered);
		await turn();
		for (const request of http.match(() => true)) request.flush({ error: code }, answered);
		await turn();
	}

	const locked = (): boolean | undefined =>
		host.querySelector<HTMLTextAreaElement>('#provider-note')?.readOnly;
	const valueOf = (selector: string): string | undefined =>
		host.querySelector<HTMLInputElement>(selector)?.value;
	const banner = (): string => textOf(host.querySelector('#provider-archived'));
	const status = (): string => textOf(host.querySelector('#provider-status'));

	it('shows the details with links, and the contacts', async () => {
		await show();

		expect(textOf(host.querySelector('h1'))).toBe('Müller Wärme GmbH');
		expect(textOf(host)).toContain('Heizung, Ölfeuerung');
		expect(host.querySelector('.provider-lines')?.textContent).toBe(
			'Musterweg 3\n12345 Musterstadt',
		);
		expect(
			[...host.querySelectorAll('dl a, .contacts a')].map((link) => link.getAttribute('href')),
		).toStrictEqual([
			'tel:+498005550103',
			'mailto:info@example.org',
			'tel:+498005550104',
			'mailto:oezlem@example.org',
		]);
		expect(textOf(host.querySelector('.contacts'))).toContain('Özlem Beispiel Kundendienst');
	});

	it.each([
		{ answered: NOT_FOUND, name: 'an unknown id' },
		{ answered: { status: 400, statusText: 'Bad Request' }, name: 'an address without an id' },
	])('shows the not-found page for $name', async ({ answered }) => {
		await open();
		http.expectOne(URL).flush({ error: 'not_found' }, answered);
		await turn();

		expect(textOf(host.querySelector('h1'))).toBe('Seite nicht gefunden');
	});

	it('shows nothing any more after a load that fails', async () => {
		await show();
		await click('#provider-archive');
		await click('#confirm-action');
		http.expectOne(`${URL}/archive`).flush(null, NO_CONTENT);
		await turn();
		http.expectOne(URL).error(new ProgressEvent('error'));
		await turn();

		expect(textOf(host.querySelector('[role="alert"]'))).toContain(
			'Der Dienstleister konnte nicht geladen werden.',
		);
		expect(textOf(host)).not.toContain('Özlem');
	});

	it('says until when the details of an archived provider are kept', async () => {
		// Shortly before midnight in UTC it is the next day in Berlin.
		await show({ ...MUELLER, archivedAt: '2126-11-02T23:30:00.000Z' });

		expect(banner()).toContain('bis zum 03.11.2129 aufbewahrt und danach gelöscht');
	});

	it.each([
		{ changes: EMPTY, name: 'they are deleted', text: 'Die Kontaktdaten wurden gelöscht.' },
		{
			changes: {},
			name: 'the next nightly run deletes them',
			text: 'Die Kontaktdaten werden in der nächsten Nacht gelöscht.',
		},
	])('says after the period that $name', async ({ changes, text }) => {
		await show({ ...MUELLER, ...changes, archivedAt: '2020-03-02T09:00:00.000Z' });

		expect(banner()).toContain('Die Frist endete am 02.03.2023.');
		expect(banner()).toContain(text);
		expect(banner()).toContain('Neue Angaben bleiben nur, wenn du die Firma zurückholst.');
	});

	it('archives after a question and brings back without one', async () => {
		await show();
		await click('#provider-archive');

		expect(http.match(isChange)).toHaveLength(0);

		await click('#confirm-action');
		http.expectOne(`${URL}/archive`).flush(null, NO_CONTENT);
		await answer({ ...MUELLER, archivedAt: '2126-11-02T09:00:00.000Z' });

		expect(status()).toBe('Der Dienstleister ist archiviert.');
		expect(textOf(host.querySelector('#provider-archive'))).toBe('Zurückholen');

		await click('#provider-archive');
		http.expectOne(`${URL}/restore`).flush(null, NO_CONTENT);
		await answer();

		expect(status()).toBe('Der Dienstleister ist nicht mehr archiviert.');
		expect(host.querySelector('#provider-archived')).toBeNull();
	});

	it('deletes after a question that names the company, and goes to the list', async () => {
		await show();
		await click('#provider-delete');

		expect(textOf(host.querySelector('#confirm-title'))).toBe('„Müller Wärme GmbH“ löschen?');
		expect(textOf(host)).toContain('Das kann nicht rückgängig gemacht werden.');

		await click('#confirm-action');
		const router = TestBed.inject(Router);
		http.expectOne(URL).flush(null, NO_CONTENT);
		await turn();

		expect(router.url).toBe('/dienstleister');
		expect(router.lastSuccessfulNavigation()?.extras.info).toStrictEqual(
			new ProviderNotice('deleted', 'Müller Wärme GmbH'),
		);
		// Nobody asks for a provider that was just deleted.
		expect(http.match(({ url }) => url.startsWith(URL))).toHaveLength(0);
	});

	it('leaves a person alone who went to another page before the deletion was answered', async () => {
		await show();
		await click('#provider-delete');
		await click('#confirm-action');
		await leave();
		http.expectOne((candidate) => isChange(candidate)).flush(null, NO_CONTENT);
		await turn();

		expect(TestBed.inject(Router).url).toBe('/aufgaben');
	});

	it('takes the answer of a save after the person left the page', async () => {
		await show();
		await click('#provider-edit');
		await type('#provider-note', 'Neu');
		await save();
		await leave();
		http.expectOne((candidate) => isChange(candidate)).flush(null, NO_CONTENT);
		await turn();

		expect(TestBed.inject(Router).url).toBe('/aufgaben');
	});

	it.each([
		{ answered: FORBIDDEN, code: 'forbidden', id: '#provider-archive', target: 'DIV' },
		{ answered: NOT_FOUND, code: 'not_found', id: '#provider-delete', target: 'H1' },
	])('moves the focus on when $code takes $id away', async ({ answered, code, id, target }) => {
		await show();
		host.querySelector<HTMLElement>(id)?.focus();
		await click(id);
		await click('#confirm-action');
		await refuse(code, answered);

		expect(host.querySelector(id)).toBeNull();
		expect(document.activeElement?.tagName).toBe(target);
	});

	it.each([
		{ answered: FORBIDDEN, code: 'forbidden', target: 'DIV' },
		{ answered: NOT_FOUND, code: 'not_found', target: 'H1' },
	])('moves the focus on when the form closes after $code', async ({ answered, code, target }) => {
		await show();
		await click('#provider-edit');
		await type('#provider-note', 'Neu');
		await save();
		await refuse(code, answered);
		await click('#provider-cancel');
		await click('#confirm-action');

		expect(host.querySelector('dialog')).toBeNull();
		expect(document.activeElement?.tagName).toBe(target);
	});

	const tasks = (): string[] =>
		[...host.querySelectorAll('[id^="task-link-"]')].map((link) => textOf(link));

	it('shows the tasks after the contacts, and keeps the details when they cannot be loaded', async () => {
		await open();
		http.expectOne(URL).flush(MUELLER);
		await turn();
		http.expectOne(TASKS_URL).error(new ProgressEvent('error'));
		await turn();

		expect([...host.querySelectorAll('h2')].map((heading) => textOf(heading))).toStrictEqual([
			'Angaben',
			'Kontakte',
			'Aufgaben',
		]);
		expect(textOf(host.querySelector('[role="alert"]'))).toContain(
			'Die Aufgaben konnten nicht geladen werden.',
		);
		expect(textOf(host.querySelector('.contacts'))).toContain('Özlem Beispiel');

		host.querySelector<HTMLElement>('app-provider-tasks button')?.click();
		await answer();

		expect(tasks()).toHaveLength(EXAMPLE_PROVIDER_TASKS.length);
	});

	it('asks for provider and tasks again when it is opened again', async () => {
		await show();

		expect(tasks()).toHaveLength(EXAMPLE_PROVIDER_TASKS.length);

		await leave();
		await TestBed.inject(Router).navigate(['/dienstleister', ID]);
		await answer({ ...MUELLER, company: 'Müller Klima GmbH' }, EXAMPLE_PROVIDER_TASKS.slice(0, 1));

		expect(textOf(host.querySelector('h1'))).toBe('Müller Klima GmbH');
		expect(tasks()).toStrictEqual(['Dachrinne reinigen']);
	});

	it('clears the tasks too when a change is refused with 403', async () => {
		await show();

		expect(tasks()).toHaveLength(EXAMPLE_PROVIDER_TASKS.length);

		await click('#provider-archive');
		await click('#confirm-action');
		http.expectOne((candidate) => isChange(candidate)).flush({ error: 'forbidden' }, FORBIDDEN);
		await turn();

		expect(tasks()).toStrictEqual([]);
		expect(textOf(host)).not.toContain('Dachrinne');
	});

	/** Asks to delete the provider, which a task still names. */
	async function deleteInUse(): Promise<void> {
		host.querySelector<HTMLElement>('#provider-delete')?.focus();
		await click('#provider-delete');
		await click('#confirm-action');
		http
			.expectOne((candidate) => isChange(candidate))
			.flush({ error: 'provider_in_use' }, CONFLICT);
	}

	const IN_USE = 'Diese Firma steht noch in Aufgaben und kann deshalb nicht gelöscht werden.';

	it('says that a provider in use cannot be deleted, and offers to archive it', async () => {
		await show();
		await deleteInUse();
		// Not one that the person can see.
		await answer(MUELLER, []);

		expect(textOf(host.querySelector('[role="alert"]'))).toContain(
			`${IN_USE} Du kannst sie stattdessen archivieren.`,
		);
		expect(textOf(host.querySelector('h1'))).toBe('Müller Wärme GmbH');

		await click('#provider-archive');
		await click('#confirm-action');
		http.expectOne(`${URL}/archive`).flush(null, NO_CONTENT);
		await answer({ ...MUELLER, archivedAt: '2126-11-02T09:00:00.000Z' });

		expect(host.querySelector('[role="alert"]')).toBeNull();
		expect(status()).toBe('Der Dienstleister ist archiviert.');
	});

	it('does not offer to archive what is archived', async () => {
		const archived = { ...MUELLER, archivedAt: '2126-11-02T09:00:00.000Z' };
		await show(archived);
		await deleteInUse();
		await answer(archived);

		const said = textOf(host.querySelector('[role="alert"]'));

		expect(said).toContain(IN_USE);
		expect(said).not.toContain('archivieren');
	});

	it('says what could not be saved of a task that was opened here', async () => {
		loseSave();
		await show();

		expect(textOf(host)).toContain(TYPED);
	});

	it('keeps what could not be saved when the provider is gone', async () => {
		loseSave();
		await open();

		expect(textOf(host)).toContain(TYPED);

		http.expectOne(URL).flush({ error: 'not_found' }, NOT_FOUND);
		await turn();

		expect(textOf(host.querySelector('h1'))).toBe('Seite nicht gefunden');
		expect(textOf(host)).toContain(TYPED);
		expect(TestBed.inject(LostSaves).own()).toHaveLength(1);
	});

	it.each([
		{ answered: NOT_FOUND, name: 'is gone', target: 'Seite nicht gefunden' },
		{ answered: FORBIDDEN, name: 'may not be seen any more', target: 'Dafür fehlt dir das Recht.' },
	])('takes the focus back from a task when the provider $name', async ({ answered, target }) => {
		// What was lost has an alert too, but that does not say where the person is.
		loseSave();
		TestBed.inject(TaskReturn).leave(`/dienstleister/${ID}`, TASKS.gutter);
		await open();
		http.expectOne(URL).flush({ error: 'refused' }, answered);
		await turn();

		expect(document.activeElement).not.toBe(document.body);
		expect(textOf(document.activeElement)).toContain(target);
		expect(document.activeElement?.closest('app-lost-saves')).toBeNull();
	});

	it('leaves the focus alone when the provider is gone and no task was closed', async () => {
		await open();
		http.expectOne(URL).flush({ error: 'not_found' }, NOT_FOUND);
		await turn();

		expect(document.activeElement).toBe(document.body);
	});

	/**
	 * Refuses the tasks.
	 *
	 * @param answered - The status.
	 */
	async function refuseTasks(answered: typeof FORBIDDEN): Promise<void> {
		http.expectOne(TASKS_URL).flush({ error: 'refused' }, answered);
		await turn();
	}

	it.each([
		{ answered: FORBIDDEN, said: 'Dafür fehlt dir das Recht.' },
		{ answered: NOT_FOUND, said: 'Seite nicht gefunden' },
	])('asks for the provider again when its tasks answer $answered.status', async (refusal) => {
		await open();
		http.expectOne(URL).flush(MUELLER);
		await turn();
		await refuseTasks(refusal.answered);
		http.expectOne(URL).flush({ error: 'refused' }, refusal.answered);
		await turn();

		expect(textOf(host)).toContain(refusal.said);
		expect(textOf(host)).not.toContain('Özlem');
		expect(http.match(({ url }) => url.startsWith(URL))).toHaveLength(0);
	});

	it('asks for the provider once per refusal of its tasks, and not after another failure', async () => {
		await open();
		http.expectOne(URL).flush(MUELLER);
		await turn();
		await refuseTasks(FORBIDDEN);
		http.expectOne(URL).flush(MUELLER);
		await turn();

		expect(textOf(host)).toContain('Özlem');
		expect(http.match(({ url }) => url.startsWith(URL))).toHaveLength(0);

		await click('app-provider-tasks button');
		await refuseTasks(FORBIDDEN);
		http.expectOne(URL).flush(MUELLER);
		await turn();
		await click('app-provider-tasks button');
		http.expectOne(TASKS_URL).error(new ProgressEvent('error'));
		await turn();

		expect(http.match(({ url }) => url.startsWith(URL))).toHaveLength(0);
	});

	it('says that a provider was created, and moves the focus there', async () => {
		await open(new ProviderNotice('created', 'Müller Wärme GmbH'));
		await answer();

		expect(status()).toBe('„Müller Wärme GmbH“ ist angelegt.');
		expect(document.activeElement?.id).toBe('provider-status');
	});

	it('saves once, based on the revision the form was opened with', async () => {
		await show();
		await click('#provider-edit');
		await type('#provider-note', 'Neu');
		// Someone else saves, and the page behind the form loads that state.
		TestBed.inject(ProvidersApi).reload();
		await answer({ ...MUELLER, email: 'neu@example.org', revision: 2 });

		await save();
		await save();
		const request = http.expectOne((candidate) => isChange(candidate));

		expect(request.request.body).toMatchObject({ note: 'Neu', revision: 1 });

		request.flush(null, NO_CONTENT);
		await answer({ ...MUELLER, note: 'Neu', revision: 2 });

		expect(host.querySelector('form')).toBeNull();
		expect(status()).toBe('Die Änderungen sind gespeichert.');
		expect(document.activeElement?.id).toBe('provider-status');
		expect(textOf(host)).toContain('Neu');
	});

	/** Asks for their state, and the load fails. */
	async function failToLoad(): Promise<void> {
		await click('#provider-latest');
		await click('#confirm-action');

		expect(host.querySelector('dialog [role="alert"]')).toBeNull();
		expect(textOf(host.querySelector('dialog'))).toContain(LOADING);

		http.expectOne(URL).error(new ProgressEvent('error'));
		await turn();

		expect(textOf(document.activeElement)).toContain('Das hat nicht geklappt.');
		expect(textOf(host.querySelector('dialog'))).not.toContain(LOADING);
	}

	describe('after someone else saved', () => {
		const theirs: Provider = {
			...MUELLER,
			contacts: [
				...MUELLER.contacts,
				{ email: null, name: 'Otto Muster', phone: null, role: null },
			],
			revision: 2,
		};

		/** @returns What the refused save sent. */
		async function saveAndRefuse(): Promise<unknown> {
			await save();
			const request = http.expectOne((candidate) => isChange(candidate));
			request.flush({ error: 'provider_changed' }, CONFLICT);
			await answer(theirs);
			return request.request.body;
		}

		beforeEach(async () => {
			await show();
			await click('#provider-edit');
			await type('#provider-note', 'Neu');
		});

		it('shows their state behind the form, which keeps its own and is refused again', async () => {
			await expect(saveAndRefuse()).resolves.toMatchObject({ revision: 1 });

			expect(textOf(host.querySelector('.contacts'))).toContain('Otto Muster');
			expect(valueOf('#provider-note')).toBe('Neu');
			expect(host.querySelectorAll('.contact')).toHaveLength(1);
			await expect(saveAndRefuse()).resolves.toMatchObject({ note: 'Neu', revision: 1 });
		});

		it('says each time that their state is loading, and that it failed', async () => {
			await saveAndRefuse();
			await failToLoad();
			// The same failure again: the alert goes and comes back, so it is announced.
			await failToLoad();

			expect(host.querySelector('#provider-latest')).not.toBeNull();
			expect(valueOf('#provider-note')).toBe('Neu');
		});

		it('takes no typing while it saves or loads their state', async () => {
			await save();

			expect(locked()).toBe(true);

			await saveAndRefuse();

			expect(locked()).toBe(false);

			await click('#provider-latest');
			await click('#confirm-action');

			expect(locked()).toBe(true);
		});

		it('loads their state into the form on request and saves on top of it', async () => {
			await saveAndRefuse();
			await click('#provider-latest');
			await click('#confirm-action');
			await answer(theirs);

			expect(host.querySelectorAll('.contact')).toHaveLength(2);
			expect(valueOf('#provider-note')).toBe('Wartung im Herbst');
			await expect(saveAndRefuse()).resolves.toMatchObject({
				contacts: theirs.contacts,
				revision: 2,
			});
		});
	});

	it('keeps the form with its values after a 403, and nothing of the page behind it', async () => {
		await show();
		await click('#provider-edit');
		await type('#provider-note', 'Neu');
		await save();
		http.expectOne((candidate) => isChange(candidate)).flush({ error: 'forbidden' }, FORBIDDEN);
		await turn();

		expect(host.querySelector('.contacts')).toBeNull();

		for (const request of http.match(() => true)) request.flush({ error: 'forbidden' }, FORBIDDEN);
		await turn();

		expect(textOf(host.querySelector('dialog'))).toContain(
			'Du darfst Dienstleister nicht mehr ändern.',
		);
		expect(valueOf('#provider-note')).toBe('Neu');
		expect(valueOf('#provider-company')).toBe('Müller Wärme GmbH');
		expect(host.querySelector('h1')).toBeNull();
	});

	it('closes the form when the account changes', async () => {
		await show();
		await click('#provider-edit');
		session.set({ ...BOARD_ME, id: ADMIN_ME.id });
		await turn();

		expect(host.querySelector('form')).toBeNull();
		expect(textOf(host)).not.toContain('Özlem');
	});
});
