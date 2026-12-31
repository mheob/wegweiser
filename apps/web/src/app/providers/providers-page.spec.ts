/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, Component } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { API_PATHS, type ListedProvider } from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { ProviderNotice } from '#/providers/provider-notice';
import { ProvidersApi } from '#/providers/providers-api';
import { ProvidersPage } from '#/providers/providers-page';
import { EXAMPLE_PROVIDER, EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';
import { settled } from '#/tasks/testing/settled';

const NEW = '11111111-0000-4000-8000-000000000009';

const textOf = (element: Element | null): string =>
	element?.textContent.replaceAll(/\s+/gu, ' ').trim() ?? '';

/** Waits until the page shows the answers and the changes. */
async function settle(): Promise<void> {
	await TestBed.inject(ApplicationRef).whenStable();
}

/* The test DOM has no modal dialogs. */
function showModal(this: HTMLDialogElement): void {
	this.open = true;
}

function close(this: HTMLDialogElement): void {
	if (!this.open) return;
	this.open = false;
	this.dispatchEvent(new Event('close'));
}

@Component({ selector: 'app-stub', template: '' })
class Stub {}

describe(ProvidersPage, () => {
	let session: FakeSession;
	let http: HttpTestingController;
	let host: HTMLElement;
	let fixture: ComponentFixture<ProvidersPage>;

	beforeEach(() => {
		HTMLDialogElement.prototype.showModal = showModal;
		HTMLDialogElement.prototype.close = close;
		session = new FakeSession(BOARD_ME);
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideRouter([{ component: Stub, path: 'dienstleister/:id' }]),
				{ provide: SessionStore, useValue: session },
			],
		});
		http = TestBed.inject(HttpTestingController);
		fixture = TestBed.createComponent(ProvidersPage);
		const root: unknown = fixture.nativeElement;
		assert(root instanceof HTMLElement);
		host = root;
		document.body.append(host);
		TestBed.tick();
	});

	afterEach(() => {
		document.body.replaceChildren();
	});

	async function answer(providers: ListedProvider[] = EXAMPLE_PROVIDERS): Promise<void> {
		http.expectOne(API_PATHS.providers).flush({ providers });
		await settle();
	}

	const status = (): string => textOf(host.querySelector('.providers-status'));
	const companies = (): string[] =>
		[...host.querySelectorAll('tbody th')].map((cell) => textOf(cell));

	async function type(text: string): Promise<void> {
		const field = host.querySelector('input[type="search"]');
		assert(field instanceof HTMLInputElement);
		field.value = text;
		field.dispatchEvent(new Event('input'));
		await settle();
	}

	async function chooseTrade(trade: string): Promise<void> {
		const select = host.querySelector('select');
		assert(select instanceof HTMLSelectElement);
		select.value = trade;
		select.dispatchEvent(new Event('change'));
		await settle();
	}

	async function toggleArchived(): Promise<void> {
		const box = host.querySelector('input[type="checkbox"]');
		assert(box instanceof HTMLInputElement);
		box.click();
		await settle();
	}

	const options = (): string[] =>
		[...host.querySelectorAll('option')].map((option) => textOf(option));

	it('lists the companies in use with link, trades, phone and number of open tasks', async () => {
		expect(status()).toBe('Die Dienstleister werden geladen.');

		await answer();

		expect([...host.querySelectorAll('tbody tr')].map((row) => textOf(row))).toStrictEqual([
			'Beispiel Dachbau Dach Keine Angabe 0',
			'Grünwerk Gartenbau Gartenpflege, Winterdienst +49 800 5550102 1',
			'Müller Wärme GmbH Heizung, Ölfeuerung +49 800 5550103 3',
		]);
		expect(
			[...host.querySelectorAll('tbody a')].map((link) => link.getAttribute('href')),
		).toStrictEqual([
			'/dienstleister/11111111-0000-4000-8000-000000000001',
			'/dienstleister/11111111-0000-4000-8000-000000000002',
			'tel:+498005550102',
			'/dienstleister/11111111-0000-4000-8000-000000000003',
			'tel:+498005550103',
		]);
		expect(status()).toBe('3 Dienstleister');
	});

	it('shows archived ones when asked, marked, and a phone without a digit as text', async () => {
		await answer();
		await toggleArchived();

		expect(companies().at(-1)).toBe('Straßenglanz Reinigung Archiviert');

		const phone = host.querySelector('tbody tr:last-child [data-label="Telefon"]');

		expect(textOf(phone)).toBe('nur per E-Mail');
		expect(phone?.querySelector('a')).toBeNull();
		expect(status()).toBe('4 Dienstleister');
	});

	it('searches, filters by trade and says how many match', async () => {
		await answer();
		await type('ÖZLEM');

		expect(companies()).toStrictEqual(['Müller Wärme GmbH']);
		expect(status()).toBe('1 Dienstleister');

		await chooseTrade('Dach');

		expect(companies()).toStrictEqual([]);
		expect(status()).toBe('Kein Dienstleister passt zu Suche und Filter.');
		expect(host.querySelector('table')).toBeNull();
	});

	it('says when only archived ones match', async () => {
		await answer();
		await type('Straßenglanz');

		expect(status()).toBe(
			'Kein Dienstleister passt zu Suche und Filter. Unter den archivierten gibt es Treffer.',
		);
	});

	it('offers the trades of the providers it shows and keeps the chosen one', async () => {
		await answer();

		expect(options()).not.toContain('Reinigung');

		await toggleArchived();
		await chooseTrade('Reinigung');
		await toggleArchived();

		expect(options()).toContain('Reinigung');
		expect(host.querySelector('select')?.value).toBe('Reinigung');
	});

	it('says when there are none yet, without a search', async () => {
		await answer([]);

		expect(status()).toBe('Noch sind keine Dienstleister eingetragen. Lege den ersten an.');
		expect(host.querySelector('input')).toBeNull();
		// One primary button: under the text while there is nothing to list, else in the page head.
		expect(host.querySelectorAll('.wg-btn--primary')).toHaveLength(1);
		expect(host.querySelector('.wg-pagehead .wg-btn')).toBeNull();
	});

	async function fillIn(company: string): Promise<void> {
		host.querySelector<HTMLElement>('#provider-create')?.click();
		await settle();
		const field = host.querySelector('#provider-company');
		assert(field instanceof HTMLInputElement);
		field.value = company;
		field.dispatchEvent(new Event('input'));
	}

	async function save(): Promise<void> {
		host.querySelector('dialog form')?.dispatchEvent(new Event('submit', { cancelable: true }));
		await settle();
	}

	it('creates a provider once and opens its page', async () => {
		await answer();
		await fillIn('Beispiel Sanitär');
		const saves = [save(), save()];
		const request = http.expectOne(({ method }) => method === 'POST');

		expect(request.request.body).toMatchObject({ company: 'Beispiel Sanitär' });

		request.flush({ id: EXAMPLE_PROVIDER.id }, { status: 201, statusText: 'Created' });
		await settled();
		http.expectOne(API_PATHS.providers).flush({ providers: EXAMPLE_PROVIDERS });
		await Promise.all(saves);
		const router = TestBed.inject(Router);

		expect(router.url).toBe(`/dienstleister/${EXAMPLE_PROVIDER.id}`);
		expect(router.lastSuccessfulNavigation()?.extras.info).toStrictEqual(
			new ProviderNotice('created', 'Beispiel Sanitär'),
		);
	});

	it('opens no page when the person left before the creation was answered', async () => {
		await answer();
		await fillIn('Beispiel Sanitär');
		const saved = save();
		const request = http.expectOne(({ method }) => method === 'POST');
		fixture.destroy();
		request.flush({ id: EXAMPLE_PROVIDER.id }, { status: 201, statusText: 'Created' });
		await settled();
		http.expectOne(API_PATHS.providers).flush({ providers: EXAMPLE_PROVIDERS });
		await saved;
		await settled();

		expect(TestBed.inject(Router).url).toBe('/');
	});

	const typed = (): string[] =>
		[...host.querySelectorAll<HTMLInputElement>('dialog input, dialog textarea')].map(
			({ value }) => value,
		);

	describe('after a creation whose answer is lost', () => {
		let before: string[];
		let saved: Promise<void>;

		beforeEach(async () => {
			await answer();
			await fillIn('Beispiel Sanitär');
			before = typed();
			saved = save();
			http.expectOne(({ method }) => method === 'POST').error(new ProgressEvent('error'));
			await settled();
			TestBed.tick();
		});

		it('points out the company when it was created after all', async () => {
			http.expectOne(API_PATHS.providers).flush({
				providers: [
					...EXAMPLE_PROVIDERS,
					{ ...EXAMPLE_PROVIDER, company: 'Beispiel Sanitär', id: NEW, openTasks: 0 },
				],
			});
			await saved;
			await settle();

			expect(textOf(host.querySelector('#provider-company-known'))).toContain(
				'Diese Firma gibt es schon.',
			);
			expect(typed()).toStrictEqual(before);
		});

		it('keeps the form as it is when the list cannot be loaded either', async () => {
			http.expectOne(API_PATHS.providers).error(new ProgressEvent('error'));
			await saved;
			await settle();

			expect(companies()).toStrictEqual([]);
			expect(textOf(host.querySelector('dialog [role="alert"]'))).toContain(
				'Das hat nicht geklappt.',
			);
			expect(typed()).toStrictEqual(before);
			expect(before).toContain('Beispiel Sanitär');
		});
	});

	it('keeps the form with its values after a 403 and empties the list behind it', async () => {
		await answer();
		await fillIn('Beispiel Sanitär');
		const saved = save();
		http
			.expectOne(({ method }) => method === 'POST')
			.flush({ error: 'forbidden' }, { status: 403, statusText: 'Forbidden' });
		await settled();
		http
			.expectOne(API_PATHS.providers)
			.flush({ error: 'forbidden' }, { status: 403, statusText: 'Forbidden' });
		await saved;
		await settle();

		expect(textOf(host.querySelector('dialog'))).toContain(
			'Du darfst Dienstleister nicht mehr ändern.',
		);
		expect(host.querySelector<HTMLInputElement>('#provider-company')?.value).toBe(
			'Beispiel Sanitär',
		);
		expect(companies()).toStrictEqual([]);

		// The button that opened the form is gone: the focus goes to what says why.
		host.querySelector<HTMLElement>('#provider-cancel')?.click();
		await settle();
		host.querySelector<HTMLElement>('#confirm-action')?.click();
		await settle();

		expect(host.querySelector('dialog')).toBeNull();
		expect(document.activeElement?.getAttribute('role')).toBe('alert');
	});

	it('shows nothing of the providers after a 403', async () => {
		await answer();
		TestBed.inject(ProvidersApi).reload();
		TestBed.tick();
		http
			.expectOne(API_PATHS.providers)
			.flush({ error: 'forbidden' }, { status: 403, statusText: 'Forbidden' });
		await settle();

		expect(textOf(host.querySelector('[role="alert"]'))).toContain('Dafür fehlt dir das Recht.');
		expect(host.querySelector('table, input, select')).toBeNull();
		expect(textOf(host)).not.toContain('Müller');
	});

	it('shows nothing of the providers once the permission is gone', async () => {
		await answer();
		session.set({ ...ADMIN_ME, id: BOARD_ME.id });
		await settle();

		expect(textOf(host.querySelector('[role="alert"]'))).toContain('Dafür fehlt dir das Recht.');
		expect(textOf(host)).not.toContain('Müller');
	});

	it('empties the list when the account changes', async () => {
		await answer();
		session.set({ ...BOARD_ME, id: ADMIN_ME.id });
		TestBed.tick();

		expect(companies()).toStrictEqual([]);
		expect(status()).toBe('Die Dienstleister werden geladen.');

		await answer([]);
	});

	it('forgets the search and the chosen trade when the account changes', async () => {
		await answer();
		await type('Grünwerk');
		await chooseTrade('Winterdienst');
		session.set({ ...BOARD_ME, id: ADMIN_ME.id });
		TestBed.tick();
		await answer();

		expect(host.querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe('');
		expect(host.querySelector('select')?.value).toBe('');
		expect(status()).toBe('3 Dienstleister');
	});

	it('takes the rows away when a later load fails', async () => {
		await answer();

		expect(companies()).toHaveLength(3);

		TestBed.inject(ProvidersApi).reload();
		TestBed.tick();
		http.expectOne(API_PATHS.providers).error(new ProgressEvent('error'));
		await settle();

		expect(companies()).toStrictEqual([]);
		expect(textOf(host.querySelector('[role="alert"]'))).toContain(
			'Die Dienstleister konnten nicht geladen werden.',
		);
		expect(textOf(host)).not.toContain('Müller');
	});

	it('keeps the rows while it asks again on the next visit', async () => {
		await answer();
		fixture.destroy();
		const next = TestBed.createComponent(ProvidersPage);
		TestBed.tick();
		const page: unknown = next.nativeElement;
		assert(page instanceof HTMLElement);

		expect(page.querySelectorAll('tbody tr')).toHaveLength(3);
		expect(textOf(page.querySelector('.providers-status'))).toBe('3 Dienstleister');

		const [roofer, ...others] = EXAMPLE_PROVIDERS;
		await answer([{ ...roofer, openTasks: 12 }, ...others]);

		expect(textOf(page.querySelector('tbody tr td:last-child'))).toBe('12');
	});

	it('says that the list could not be loaded', async () => {
		http.expectOne(API_PATHS.providers).error(new ProgressEvent('error'));
		await settle();

		expect(textOf(host.querySelector('[role="alert"]'))).toContain(
			'Die Dienstleister konnten nicht geladen werden.',
		);
		expect(status()).toBe('');
	});
});
