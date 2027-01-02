/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { addDays, API_PATHS, type ListedMaintenance, weekStartOf } from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { MaintenanceApi } from '#/maintenance/maintenance-api';
import { MaintenanceDialogComponent } from '#/maintenance/maintenance-dialog';
import { MaintenancePage } from '#/maintenance/maintenance-page';
import {
	exampleDate,
	exampleEntry,
	exampleMaintenance,
} from '#/maintenance/testing/example-maintenance';
import { formatDue, todayInBerlin } from '#/tasks/due-date';
import { LostSaves } from '#/tasks/lost-saves';
import { settled } from '#/tasks/testing/settled';

const textOf = (element: Element | null): string =>
	element?.textContent.replaceAll(/\s+/gu, ' ').trim() ?? '';

const german = (day: string): string => formatDue(day, 'de');

/* The test DOM has no modal dialogs. */
function showModal(this: HTMLDialogElement): void {
	this.open = true;
}

async function settle(): Promise<void> {
	await TestBed.inject(ApplicationRef).whenStable();
}

describe(MaintenancePage, () => {
	let session: FakeSession;
	let http: HttpTestingController;
	let host: HTMLElement;
	let fixture: ComponentFixture<MaintenancePage>;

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
		fixture = TestBed.createComponent(MaintenancePage);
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

	it('lists weekly entries on their own, without a next date by place', async () => {
		const from = weekStartOf(todayInBerlin(new Date()));
		await answer([
			exampleEntry(1, {
				dates: [],
				interval: { count: 1, unit: 'week' },
				name: 'Kontrolle Keller',
				performer: 'house_staff',
				reportExpected: false,
				weekly: { marks: [], periods: [{ from, to: null }] },
			}),
		]);

		const section = host.querySelector('[aria-labelledby="maintenance-weekly"]');

		expect(textOf(section)).toContain('Wöchentlich');
		expect(textOf(section)).toContain(
			'Kontrolle Keller Hauspersonal Noch ist keine Woche bestätigt.',
		);
		expect(textOf(host.querySelector('.maintenance-entry'))).not.toContain('Nächster Termin');
	});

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

	it('says when the outage is on the line to announce it, and to ask the property management', async () => {
		const today = todayInBerlin(new Date());
		const start = addDays(today, 10);
		const late = addDays(today, -20);
		await answer([
			exampleEntry(1, {
				announceDays: 7,
				dates: [exampleDate(1, { appointment: { date: start, time: null }, due: start })],
				name: 'Wartung Aufzug 2',
				performer: 'provider',
			}),
			exampleEntry(2, {
				dates: [exampleDate(2, { due: late })],
				name: 'Sichtprüfung Gelände',
				performer: 'property_management',
			}),
			exampleEntry(3, {
				dates: [exampleDate(3, { due: late })],
				name: 'Prüfung Dach',
				performer: 'board',
			}),
		]);

		const lines = [...host.querySelectorAll('[aria-labelledby="maintenance-todo"] li')].map(
			(line) => textOf(line),
		);

		expect(lines.find((line) => line.includes('Aufzug 2'))).toContain(
			`Ausfall ${german(start)}, ankündigen bis ${german(addDays(start, -7))}`,
		);
		expect(lines.filter((line) => line.includes('nachfragen'))).toHaveLength(1);
		expect(lines.find((line) => line.includes('Gelände'))).toContain('nachfragen');
	});

	it('says that there are only ended entries and points to the switch', async () => {
		const today = todayInBerlin(new Date());
		await answer(exampleMaintenance(today).filter(({ endedAt }) => endedAt !== null));

		expect(status()).toBe('Es gibt nur beendete Einträge. Mit „Beendete anzeigen“ siehst du sie.');

		const ended = host.querySelector<HTMLInputElement>('.maintenance-filter input');
		assert(ended !== null);
		ended.click();
		await settle();

		expect(status()).toBe('1 Eintrag');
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

	it('shows what was not saved, and still focuses its own alert after a 403', async () => {
		TestBed.inject(LostSaves).add({
			account: BOARD_ME.id,
			code: 'request_failed',
			field: 'Termin entfällt',
			name: 'Wartung Aufzug 1',
			text: 'Umbau',
		});
		await answer();

		expect(textOf(host.querySelector('app-lost-saves'))).toContain('Umbau');

		const forbidden = { status: 403, statusText: 'Forbidden' };
		TestBed.inject(MaintenanceApi).reload();
		TestBed.tick();
		http.expectOne(API_PATHS.maintenance).flush({ error: 'forbidden' }, forbidden);
		http.expectOne(`${API_PATHS.maintenance}/people`).flush({ error: 'forbidden' }, forbidden);
		await settle();

		const alert = document.activeElement;

		expect(textOf(alert)).toContain('Dafür fehlt dir das Recht.');
		expect(alert?.closest('app-lost-saves')).toBeNull();
	});

	it('keeps a refused new entry for later when the page was left', async () => {
		HTMLDialogElement.prototype.showModal = showModal;
		await answer();
		host.querySelector<HTMLElement>('#maintenance-create')?.click();
		await settle();
		const dialog: unknown = fixture.debugElement.query(
			By.directive(MaintenanceDialogComponent),
		).componentInstance;
		assert(dialog instanceof MaintenanceDialogComponent);
		const { announceDays, interval, kind, note, performer, reportExpected } = exampleEntry(1);
		dialog.submitted.emit({
			due: '2030-01-01',
			input: {
				announceDays,
				interval,
				kind,
				name: 'Wartung Tor',
				note,
				performer,
				place: 'Zufahrt',
				providerId: null,
				reportExpected,
				responsibleIds: [],
			},
		});
		const request = http.expectOne({ method: 'POST', url: API_PATHS.maintenance });

		fixture.destroy();
		request.flush({ error: 'request_failed' }, { status: 500, statusText: 'Server Error' });
		// The lists are read again after it, so the app is not stable.
		await settled();

		expect(TestBed.inject(LostSaves).own()).toStrictEqual([
			{
				account: BOARD_ME.id,
				code: 'request_failed',
				field: 'Eintrag anlegen',
				name: 'Wartung Tor',
				reason: 'maintenance.lost.failed',
				text: 'Wartung Tor · Zufahrt',
			},
		]);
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
