/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { MeResponse, ProjectListResponse } from '@wegweiser/shared';
import { assert, describe, expect, it } from 'vite-plus/test';

import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { ProjectsPage } from '#/projects/projects-page';
import {
	EXAMPLE_PROJECTS,
	type FakeProjectsApi,
	provideProjects,
} from '#/projects/testing/fake-projects-api';

/**
 * Renders the page.
 *
 * @param me - The signed-in person.
 * @param list - The projects of the person.
 * @param created - Receives the fake API.
 * @returns The element of the page.
 */
async function render(
	me: MeResponse,
	list: ProjectListResponse,
	created?: (fake: FakeProjectsApi) => void,
): Promise<HTMLElement> {
	TestBed.configureTestingModule({
		providers: [provideProjects(list, {}, created), provideFakeSession(me), provideRouter([])],
	});
	const fixture = TestBed.createComponent(ProjectsPage);
	await fixture.whenStable();
	const host: unknown = fixture.nativeElement;
	assert(host instanceof HTMLElement);
	return host;
}

const textOf = (element: Element | null): string =>
	element?.textContent.replaceAll(/\s+/gu, ' ').trim() ?? '';

describe(ProjectsPage, () => {
	it('lists each project with its name, open tasks and link', async () => {
		const host = await render(BOARD_ME, EXAMPLE_PROJECTS);
		const cards = [...host.querySelectorAll('a.wg-card')];

		expect(cards.map((card) => textOf(card))).toStrictEqual([
			'Gartenpflege 1 offene Aufgabe',
			'Treppenhaus 3 offene Aufgaben',
			'Winterdienst Keine offene Aufgabe Archiviert',
		]);
		expect(cards[0]?.getAttribute('href')).toBe(`/projekte/${EXAMPLE_PROJECTS.projects[0]?.id}`);
	});

	it('offers "Projekt anlegen" only with projects.create', async () => {
		const board = await render(BOARD_ME, EXAMPLE_PROJECTS);

		expect(board.querySelector('.wg-btn--primary')).toBeNull();

		TestBed.resetTestingModule();
		const admin = await render(ADMIN_ME, EXAMPLE_PROJECTS);

		expect(textOf(admin.querySelector('.wg-btn--primary'))).toBe('Projekt anlegen');
	});

	it('links to the service providers only with their permission', async () => {
		const board = await render(BOARD_ME, EXAMPLE_PROJECTS);

		const link = board.querySelector('a[href="/dienstleister"]');

		expect(textOf(link)).toBe('Dienstleister');
		// The guided tour points at it on a phone.
		expect(link?.matches('[data-tour="providers"]')).toBe(true);

		TestBed.resetTestingModule();
		const admin = await render(ADMIN_ME, EXAMPLE_PROJECTS);

		expect(admin.querySelector('a[href="/dienstleister"]')).toBeNull();
	});

	it('links to the maintenance only with its permission', async () => {
		const board = await render(BOARD_ME, EXAMPLE_PROJECTS);

		expect(textOf(board.querySelector('a[href="/wartung"]'))).toBe('Wartung');

		TestBed.resetTestingModule();
		const admin = await render(ADMIN_ME, EXAMPLE_PROJECTS);

		expect(admin.querySelector('a[href="/wartung"]')).toBeNull();
	});

	it('loads the list again each time it opens, so counts and rights are current', async () => {
		const fakes: FakeProjectsApi[] = [];
		await render(BOARD_ME, EXAMPLE_PROJECTS, (fake) => {
			fakes.push(fake);
		});

		expect(fakes.map((fake) => fake.reloads)).toStrictEqual([1]);
	});

	it('says that there are no projects, and how one comes to be', async () => {
		const admin = await render(ADMIN_ME, { projects: [] });

		expect(textOf(admin)).toContain('Lege das erste Projekt an.');

		TestBed.resetTestingModule();
		const board = await render(BOARD_ME, { projects: [] });

		expect(textOf(board)).toContain('Sobald du Zugriff auf ein Projekt hast');
		expect(board.querySelector('a.wg-card')).toBeNull();
	});
});
