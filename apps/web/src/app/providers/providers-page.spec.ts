/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_PATHS, type Provider } from '@wegweiser/shared';
import { assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { ProvidersApi } from '#/providers/providers-api';
import { ProvidersPage } from '#/providers/providers-page';
import { EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';

const textOf = (element: Element | null): string =>
	element?.textContent.replaceAll(/\s+/gu, ' ').trim() ?? '';

/** Waits until the page shows the answers and the changes. */
async function settle(): Promise<void> {
	await TestBed.inject(ApplicationRef).whenStable();
}

describe(ProvidersPage, () => {
	let session: FakeSession;
	let http: HttpTestingController;
	let host: HTMLElement;

	beforeEach(() => {
		session = new FakeSession(BOARD_ME);
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideRouter([]),
				{ provide: SessionStore, useValue: session },
			],
		});
		http = TestBed.inject(HttpTestingController);
		const root: unknown = TestBed.createComponent(ProvidersPage).nativeElement;
		assert(root instanceof HTMLElement);
		host = root;
		TestBed.tick();
	});

	async function answer(providers: Provider[] = EXAMPLE_PROVIDERS): Promise<void> {
		http.expectOne(API_PATHS.providers).flush({ providers });
		await settle();
	}

	const status = (): string => textOf(host.querySelector('[role="status"]'));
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

	it('lists the companies in use with link, trades and phone', async () => {
		expect(status()).toBe('Die Dienstleister werden geladen.');

		await answer();

		expect([...host.querySelectorAll('tbody tr')].map((row) => textOf(row))).toStrictEqual([
			'Beispiel Dachbau Dach Keine Angabe',
			'Grünwerk Gartenbau Gartenpflege, Winterdienst 0800 555 01 02',
			'Müller Wärme GmbH Heizung, Ölfeuerung +49 (0) 800 / 555-01 03',
		]);
		expect(
			[...host.querySelectorAll('tbody a')].map((link) => link.getAttribute('href')),
		).toStrictEqual([
			'/dienstleister/11111111-0000-4000-8000-000000000001',
			'/dienstleister/11111111-0000-4000-8000-000000000002',
			'tel:08005550102',
			'/dienstleister/11111111-0000-4000-8000-000000000003',
			'tel:+498005550103',
		]);
		expect(status()).toBe('3 Dienstleister');
	});

	it('shows archived ones when asked, marked, and a phone without a digit as text', async () => {
		await answer();
		await toggleArchived();

		expect(companies().at(-1)).toBe('Straßenglanz Reinigung Archiviert');
		expect(textOf(host.querySelector('tbody tr:last-child td:last-child'))).toBe('nur per E-Mail');
		expect(host.querySelector('tbody tr:last-child td:last-child a')).toBeNull();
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

		expect(status()).toBe('Noch sind keine Dienstleister eingetragen.');
		expect(host.querySelector('input')).toBeNull();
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

	it('says that the list could not be loaded', async () => {
		http.expectOne(API_PATHS.providers).error(new ProgressEvent('error'));
		await settle();

		expect(textOf(host.querySelector('[role="alert"]'))).toContain(
			'Die Dienstleister konnten nicht geladen werden.',
		);
		expect(status()).toBe('');
	});
});
