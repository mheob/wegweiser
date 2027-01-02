/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_PATHS, type ListedMaintenance } from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { MaintenanceApi } from '#/maintenance/maintenance-api';
import { MaintenancePage } from '#/maintenance/maintenance-page';
import { exampleMaintenance } from '#/maintenance/testing/example-maintenance';

const textOf = (element: Element | null): string =>
	element?.textContent.replaceAll(/\s+/gu, ' ').trim() ?? '';

async function settle(): Promise<void> {
	await TestBed.inject(ApplicationRef).whenStable();
}

describe(MaintenancePage, () => {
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
		const fixture = TestBed.createComponent(MaintenancePage);
		const root: unknown = fixture.nativeElement;
		assert(root instanceof HTMLElement);
		host = root;
		document.body.append(host);
		TestBed.tick();
	});

	afterEach(() => {
		document.body.replaceChildren();
	});

	async function answer(entries: ListedMaintenance[] = exampleMaintenance()): Promise<void> {
		http.expectOne(API_PATHS.maintenance).flush({ entries });
		http.expectOne(`${API_PATHS.maintenance}/people`).flush({ people: [] });
		http.expectOne(API_PATHS.providers).flush({ providers: [] });
		await settle();
	}

	const status = (): string => textOf(host.querySelector('.maintenance-status'));

	it('says what it is and shows the three lists', async () => {
		expect(status()).toBe('Die Wartungen werden geladen.');

		await answer();

		expect(textOf(host)).toContain(
			'Das ist die Kontrollliste des Beirats. Den offiziellen Nachweis führt die Hausverwaltung.',
		);
		expect([...host.querySelectorAll('h2')].map((heading) => textOf(heading))).toStrictEqual([
			'Zu tun',
			'Nächste 90 Tage',
			'Alle nach Anlage',
		]);
		// The ended entry is hidden.
		expect(status()).toBe('4 Einträge');
		expect(textOf(host)).not.toContain('Tausch Rauchmelder');
	});

	it('counts again with the filters and says when none match', async () => {
		await answer();
		const [kind, performer] = host.querySelectorAll('select');
		assert(kind instanceof HTMLSelectElement);
		assert(performer instanceof HTMLSelectElement);

		kind.value = 'inspection';
		kind.dispatchEvent(new Event('change'));
		await settle();

		expect(status()).toBe('1 Eintrag');

		performer.value = 'board';
		performer.dispatchEvent(new Event('change'));
		await settle();

		expect(status()).toBe('Kein Eintrag passt zu den Filtern.');
	});

	it('says that there is nothing yet', async () => {
		await answer([]);

		expect(status()).toBe('Noch ist nichts eingetragen. Lege den ersten Eintrag an.');
		expect(host.querySelector('select')).toBeNull();
		expect(host.querySelectorAll('#maintenance-create')).toHaveLength(1);
	});

	it('is cleared when another account without the permission takes over', async () => {
		await answer();

		session.set(ADMIN_ME);
		TestBed.tick();
		await settle();

		expect(textOf(host)).not.toContain('Aufzug');
		expect(textOf(host.querySelector('[role="alert"]'))).toContain('Dafür fehlt dir das Recht.');
	});

	it('is cleared after a 403', async () => {
		await answer();
		const forbidden = { status: 403, statusText: 'Forbidden' };

		TestBed.inject(MaintenanceApi).reload();
		TestBed.tick();
		http.expectOne(API_PATHS.maintenance).flush({ error: 'forbidden' }, forbidden);
		http.expectOne(`${API_PATHS.maintenance}/people`).flush({ error: 'forbidden' }, forbidden);
		await settle();

		expect(textOf(host)).not.toContain('Aufzug');
		expect(textOf(host.querySelector('[role="alert"]'))).toContain('Dafür fehlt dir das Recht.');
	});
});
