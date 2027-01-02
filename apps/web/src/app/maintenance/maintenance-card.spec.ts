/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { provideHttpClient } from '@angular/common/http';
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest,
} from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { addDays, API_PATHS, type ListedMaintenance, weekStartOf } from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { MaintenanceCardComponent } from '#/maintenance/maintenance-card';
import { exampleDate, exampleEntry } from '#/maintenance/testing/example-maintenance';
import { todayInBerlin } from '#/tasks/due-date';
import { settled } from '#/tasks/testing/settled';

const PEOPLE_URL = `${API_PATHS.maintenance}/people`;

const textOf = (element: Element | null | undefined): string =>
	element?.textContent.replaceAll(/\s+/gu, ' ').trim() ?? '';

/**
 * @param n - A number that tells the entry apart; the higher, the later its due date.
 * @returns An overdue own entry: one line.
 */
const overdue = (n: number): ListedMaintenance =>
	exampleEntry(n, {
		dates: [exampleDate(n, { due: `2000-01-0${String(n)}` })],
		performer: 'board',
		reportExpected: false,
	});

async function turn(): Promise<void> {
	await settled();
	TestBed.tick();
	await settled();
	TestBed.tick();
}

describe(MaintenanceCardComponent, () => {
	let session: FakeSession;
	let http: HttpTestingController;
	let host: HTMLElement;
	let fixture: ComponentFixture<MaintenanceCardComponent>;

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
	});

	afterEach(() => {
		document.body.replaceChildren();
	});

	async function create(): Promise<void> {
		fixture = TestBed.createComponent(MaintenanceCardComponent);
		const root: unknown = fixture.nativeElement;
		assert(root instanceof HTMLElement);
		host = root;
		document.body.append(host);
		await turn();
	}

	const lists = (): TestRequest[] =>
		http.match(API_PATHS.maintenance).filter((request) => !request.cancelled);

	async function answer(entries: ListedMaintenance[]): Promise<void> {
		for (const request of lists()) request.flush({ entries });
		for (const request of http.match(PEOPLE_URL)) request.flush({ people: [] });
		await turn();
	}

	const lines = (): string[] => [...host.querySelectorAll('li')].map((line) => textOf(line));

	const SEVEN = [7, 6, 5, 4, 3, 2, 1].map((n) => overdue(n));

	it('says that it loads', async () => {
		await create();

		expect(textOf(host)).toContain('Die Wartungen werden geladen.');
	});

	it('shows the first five of what needs someone', async () => {
		await create();
		await answer(SEVEN);

		expect(lines()).toHaveLength(5);
		expect(lines()[0]).toContain('Überfällig Eintrag 1 Beirat fällig bis 01.01.2000');
		expect(lines()[4]).toContain('Eintrag 5');

		const more = host.querySelector('a.wg-card__more');

		expect(textOf(more)).toBe('Mehr anzeigen');
		expect(more?.getAttribute('href')).toBe('/wartung');
	});

	it('leads from a line to its entry', async () => {
		await create();
		await answer([overdue(1)]);

		expect(host.querySelector('li a')?.getAttribute('href')).toBe(`/wartung/${overdue(1).id}`);
	});

	it('names missing weeks in one line', async () => {
		const today = todayInBerlin(new Date());
		const from = weekStartOf(addDays(today, -100));
		await create();
		await answer([
			exampleEntry(1, {
				dates: [],
				interval: { count: 1, unit: 'week' },
				performer: 'house_staff',
				reportExpected: false,
				weekly: { marks: [], periods: [{ from, to: from }] },
			}),
		]);

		expect(lines()).toHaveLength(1);
		expect(lines()[0]).toMatch(/Fehlt Eintrag 1 Hauspersonal KW \d+/u);
	});

	it('says that nothing is to do, and still leads to the page', async () => {
		await create();
		await answer([]);

		expect(lines()).toStrictEqual([]);
		expect(textOf(host)).toContain('In der Wartung ist gerade nichts zu tun.');
		expect(host.querySelector('a.wg-card__more')).not.toBeNull();
	});

	it('shows a failed load with a way to try again', async () => {
		await create();
		for (const request of lists()) request.error(new ProgressEvent('error'));
		await turn();

		expect(textOf(host)).toContain('Die Wartungen konnten nicht geladen werden.');

		host.querySelector<HTMLButtonElement>('.load-retry')?.click();
		await turn();
		// The people were still on their way, so they are asked again after their answer.
		for (const request of http.match(PEOPLE_URL)) request.flush({ people: [] });
		await turn();
		await answer([overdue(1)]);

		expect(host.querySelector('[role="alert"]')).toBeNull();
		expect(lines()).toHaveLength(1);
	});

	it('shows another account nothing of before', async () => {
		await create();
		await answer([overdue(1)]);

		session.set({ ...BOARD_ME, id: ADMIN_ME.id });
		await turn();

		expect(textOf(host)).not.toContain('Eintrag 1');

		session.set(ADMIN_ME);
		await turn();

		expect(lists()).toStrictEqual([]);
		expect(textOf(host)).not.toContain('Eintrag 1');
	});
});
