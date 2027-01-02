/* oxlint-disable typescript/prefer-readonly-parameter-types -- test data and requests are mutable */
import { TestBed } from '@angular/core/testing';
import type { ProjectListResponse } from '@wegweiser/shared';
import { API_PATHS } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { I18n } from '#/i18n/i18n';
import { OverviewPage } from '#/pages/overview-page';
import { EXAMPLE_PROJECTS } from '#/projects/testing/fake-projects-api';
import { EXAMPLE_MY_TASKS, exampleMyTask, MY_TASKS } from '#/tasks/testing/example-my-tasks';
import { MyPages, textOf } from '#/tasks/testing/my-pages-harness';

const TEXT = 'Hier siehst du deine nächsten Aufgaben und deine Projekte.';

describe(OverviewPage, () => {
	let pages: MyPages;

	beforeEach(() => {
		pages = new MyPages();
	});

	afterEach(() => {
		document.body.replaceChildren();
	});

	const lead = (): string => textOf(pages.host.querySelector('p.wg-pagehead__lead'));
	const card = (selector: string): HTMLElement => {
		const found = pages.host.querySelector<HTMLElement>(selector);
		if (found === null) throw new Error(`The page has no ${selector}.`);
		return found;
	};
	const tasks = (): HTMLElement => card('app-next-tasks-card');
	const taskNames = (): string[] =>
		[...tasks().querySelectorAll('[id^="task-link-"]')].map((link) => textOf(link));
	const projects = (): HTMLElement => card('app-projects-card');

	describe('the lead', () => {
		it('greets the person by the first word of the name in one sentence', async () => {
			await pages.visit('/');

			expect(lead()).toBe(
				'Hallo Erika, hier siehst du deine nächsten Aufgaben und deine Projekte.',
			);

			pages.session.set({ ...BOARD_ME, name: 'Cher' });
			await pages.turn();

			expect(lead()).toContain('Hallo Cher, ');
		});

		it('leaves the greeting out without a name', async () => {
			pages.session.set(null);
			await pages.visit('/');

			expect(lead()).toBe(TEXT);
		});

		it('follows a language switch', async () => {
			await pages.visit('/');
			await TestBed.inject(I18n).use('en');
			await pages.turn();

			expect(lead()).toBe('Hello Erika, here are your next tasks and your projects.');
		});
	});

	describe('"Meine nächsten Aufgaben"', () => {
		it('shows the first five in the order of the list', async () => {
			pages.tasks = [...EXAMPLE_MY_TASKS, exampleMyTask(MY_TASKS.paint, 'Zaun streichen')];
			await pages.open('/');

			expect(taskNames()).toStrictEqual(EXAMPLE_MY_TASKS.map(({ name }) => name));
		});

		it('shows the project, the date and the parent of a sub-task', async () => {
			await pages.open('/');
			const [first, , subtask, undated] = [...tasks().querySelectorAll('li')].map((row) =>
				textOf(row),
			);

			expect(first).toContain('Gartenpflege');
			expect(first).toContain('15.01.2000 Überfällig');
			expect(subtask).toContain('Unteraufgabe von „Dachrinne reinigen“');
			expect(undated).toContain('Treppenhaus');
			expect(undated).toContain('Ohne Datum');
		});

		it('leads to the whole list, also when it is empty', async () => {
			pages.tasks = [];
			await pages.open('/');
			const link = tasks().querySelector('a.wg-card__more');

			expect(textOf(link)).toBe('Alle ansehen');
			expect(link?.getAttribute('href')).toBe('/meine-aufgaben');
			expect(textOf(tasks())).toContain('Du hast keine offenen Aufgaben.');
		});
	});

	describe('"Projekte"', () => {
		it('lists the projects that are not archived with their open tasks', async () => {
			await pages.open('/');
			const rows = [...projects().querySelectorAll('li')];

			expect(rows.map((row) => textOf(row))).toStrictEqual([
				'Gartenpflege 1 offene Aufgabe',
				'Treppenhaus 3 offene Aufgaben',
			]);
			expect(rows[0]?.querySelector('a')?.getAttribute('href')).toBe(
				`/projekte/${EXAMPLE_PROJECTS.projects[0]?.id}`,
			);
			expect(projects().querySelector('a.wg-card__more')?.getAttribute('href')).toBe('/projekte');
		});

		it.each([
			{ list: { projects: [] } satisfies ProjectListResponse, what: 'no projects' },
			{
				list: { projects: EXAMPLE_PROJECTS.projects.filter(({ archived }) => archived) },
				what: 'only archived ones',
			},
		])('says so with $what', async ({ list }) => {
			pages.projects = list;
			await pages.open('/');

			expect(textOf(projects())).toContain('Du hast keine laufenden Projekte.');
		});

		it('loads the list again on every visit', async () => {
			await pages.open('/');
			await pages.open('/meine-aufgaben');
			await pages.visit('/');

			expect(pages.http.match(API_PATHS.projects)).toHaveLength(1);
		});
	});

	it('shows the maintenance only to who may manage it, and else asks nothing', async () => {
		pages.session.set(ADMIN_ME);
		await pages.visit('/');

		expect(pages.host.querySelector('app-maintenance-card')).toBeNull();
		expect(pages.http.match(({ url }) => url.startsWith(API_PATHS.maintenance))).toStrictEqual([]);

		pages.session.set(BOARD_ME);
		await pages.answer();

		expect(pages.host.querySelector('app-maintenance-card')).not.toBeNull();
	});

	it('says that both cards load', async () => {
		await pages.visit('/');

		expect(textOf(tasks())).toContain('Deine Aufgaben werden geladen.');
		expect(textOf(projects())).toContain('Die Projekte werden geladen.');
	});

	it('shows a failure in its own card, with a way to try again', async () => {
		await pages.visit('/');
		for (const request of pages.lists()) request.error(new ProgressEvent('error'));
		for (const request of pages.http.match(API_PATHS.projects)) {
			request.error(new ProgressEvent('error'));
		}
		await pages.turn();

		expect(textOf(tasks())).toContain('Deine Aufgaben konnten nicht geladen werden.');
		expect(textOf(projects())).toContain('Die Projekte konnten nicht geladen werden.');

		const retry = projects().querySelector<HTMLButtonElement>('.load-retry');
		retry?.focus();
		retry?.click();
		await pages.answer();

		expect(pages.host.querySelector('[role="alert"]')).toBeNull();
		expect(document.activeElement?.id).toBe('projects-card-title');
	});

	it('does not show the failure of an earlier visit while the projects load again', async () => {
		await pages.visit('/');
		for (const request of pages.http.match(API_PATHS.projects)) {
			request.error(new ProgressEvent('error'));
		}
		await pages.open('/meine-aufgaben');
		await pages.visit('/');

		expect(projects().querySelector('[role="alert"]')).toBeNull();
		expect(textOf(projects())).toContain('Die Projekte werden geladen.');

		for (const request of pages.http.match(API_PATHS.projects)) {
			request.error(new ProgressEvent('error'));
		}
		await pages.turn();

		expect(projects().querySelector('[role="alert"]')).not.toBeNull();
	});

	it('shows another account nothing of before', async () => {
		await pages.open('/');
		pages.session.set(ADMIN_ME);
		await pages.turn();

		expect(textOf(pages.host)).not.toContain('Dachrinne');
		expect(textOf(pages.host)).not.toContain('Gartenpflege');
	});
});
