/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { TaskSummary } from '@wegweiser/shared';
import { afterEach, assert, describe, expect, it } from 'vite-plus/test';

import { TaskBoardComponent } from '#/projects/task-board';
import { EXAMPLE_PROJECT, SECTIONS, TASKS } from '#/projects/testing/example-project';
import {
	answer,
	arrive,
	byId,
	change,
	check,
	dragTask,
	field,
	menuButtons,
	moves,
	openMove,
	type Page,
	press,
	render,
	row,
	textOf,
} from '#/projects/testing/project-page-harness';
import type { ProjectPageOptions } from '#/projects/testing/project-page-providers';

const board = async (options: ProjectPageOptions = {}): Promise<Page> =>
	render({ view: 'board', ...options });

/**
 * @param host - The page.
 * @returns What each column shows: its count and the names of its cards.
 */
const columns = (host: HTMLElement): unknown[] =>
	[...host.querySelectorAll('app-task-board section')].map((column) => ({
		cards: [...column.querySelectorAll('li[id^="task-row-"] a')].map((link) => textOf(link)),
		count: textOf(column.querySelector('.board-count')),
		name: textOf(column.querySelector('h2')),
	}));

const inSection = (id: string, sectionId: string): TaskSummary[] => {
	const moved = EXAMPLE_PROJECT.tasks.find((task) => task.id === id);
	assert(moved);
	return [...EXAMPLE_PROJECT.tasks.filter((task) => task !== moved), { ...moved, sectionId }];
};

describe(TaskBoardComponent, () => {
	afterEach(() => {
		document.body.replaceChildren();
	});

	it('shows a column for each section with the number of its cards', async () => {
		const { host } = await board();

		expect(columns(host)).toStrictEqual([
			{
				cards: ['Dachrinne reinigen', 'Hecke schneiden'],
				count: '2 Aufgaben',
				name: 'Zu erledigen',
			},
			{ cards: ['Angebot Gärtner einholen'], count: '1 Aufgabe', name: 'In Arbeit' },
			{ cards: [], count: '0 Aufgaben', name: 'Erledigt' },
		]);
		expect(host.querySelector('table')).toBeNull();
	});

	it('shows name, date with the overdue mark, priority, people and sub-tasks on a card', async () => {
		const { host } = await board();
		const card = row(host, TASKS.gutter);

		expect(card.querySelector('a')?.getAttribute('href')).toBe(`/aufgaben/${TASKS.gutter}`);
		expect(textOf(card)).toMatch(
			/Dachrinne reinigen.*1 von 3 Unteraufgaben.*Fällig.*15\.01\.2000.*Überfällig.*Priorität.*Hoch.*Verantwortlich.*Beirat/u,
		);
		expect(textOf(row(host, TASKS.hedge))).not.toMatch(/Fällig|Priorität/u);
		expect(textOf(row(host, TASKS.contractor))).toContain('Max Muster Nicht mehr wählbar');
	});

	it('follows the filter and the order of the toolbar', async () => {
		const page = await board();
		await change(page, { show: 'done' });

		expect(columns(page.host)).toMatchObject([
			{ cards: [] },
			{ cards: ['Rasen mähen'], count: '1 Aufgabe' },
			{ cards: [] },
		]);

		await change(page, { show: 'open', sort: 'name' });

		expect(menuButtons(await openMove(page, TASKS.hedge))).toStrictEqual([
			'In den Abschnitt In Arbeit',
			'In den Abschnitt Erledigt',
		]);
	});

	it('keeps a ticked card until the server agreed, then moves the focus on', async () => {
		const page = await board({ answers: { hold: true } });
		check(page.host, TASKS.gutter).focus();
		check(page.host, TASKS.gutter).click();
		await page.fixture.whenStable();

		expect(row(page.host, TASKS.gutter).getAttribute('aria-busy')).toBe('true');

		await answer(page, 0);

		expect(page.host.querySelector(`#task-row-${TASKS.gutter}`)).toBeNull();
		expect(document.activeElement).toBe(check(page.host, TASKS.hedge));
	});

	it('adds a task to a column with its name and Enter', async () => {
		const page = await board();
		const input = field(page.host, `task-new-${SECTIONS.progress}`);
		input.value = 'Laub rechen';
		input.form?.requestSubmit();
		await page.fixture.whenStable();

		expect(moves(page)).toStrictEqual([
			[EXAMPLE_PROJECT.id, { name: 'Laub rechen', sectionId: SECTIONS.progress }],
		]);
	});

	it('moves to another column by menu and keeps the focus on the task', async () => {
		const page = await board();
		press(await openMove(page, TASKS.gutter), 'In den Abschnitt In Arbeit');
		await page.fixture.whenStable();

		expect(moves(page)).toStrictEqual([[TASKS.gutter, { index: 2, sectionId: SECTIONS.progress }]]);

		await arrive(page, inSection(TASKS.gutter, SECTIONS.progress));

		expect(document.activeElement).toBe(byId(page.host, `task-move-${TASKS.gutter}`));
	});

	it('leaves a card where it is when its move is refused, and says so', async () => {
		const page = await board({ answers: { hold: true } });
		press(await openMove(page, TASKS.gutter), 'Nach unten');
		await answer(page, 0, 'not_found');
		const alert = page.host.querySelector('[role="alert"]');

		expect(textOf(alert)).toContain('Dachrinne reinigen');
		expect(document.activeElement).toBe(alert);
		expect(columns(page.host)).toMatchObject([
			{ cards: ['Dachrinne reinigen', 'Hecke schneiden'] },
			{},
			{},
		]);
	});

	it('moves a card dragged within its column and into another one', async () => {
		const page = await board();
		await dragTask(page, TASKS.hedge, { clientY: 10, target: `task-row-${TASKS.gutter}` });

		expect(moves(page)).toStrictEqual([[TASKS.hedge, { index: 0 }]]);

		await arrive(page, [...EXAMPLE_PROJECT.tasks]);
		await dragTask(page, TASKS.gutter, { clientY: 0, target: `section-${SECTIONS.done}` });

		expect(moves(page)[1]).toStrictEqual([TASKS.gutter, { index: 0, sectionId: SECTIONS.done }]);
	});

	it('closes an open menu with a drop', async () => {
		const page = await board();
		await openMove(page, TASKS.hedge);
		await dragTask(page, TASKS.hedge, { clientY: 10, target: `task-row-${TASKS.gutter}` });

		expect(page.host.querySelector('[id^="task-move-menu-"]')).toBeNull();
	});

	it.each([
		{ name: 'read', project: { ...EXAMPLE_PROJECT, level: 'read' as const } },
		{ name: 'archived', project: { ...EXAMPLE_PROJECT, archived: true, level: 'manage' as const } },
	])('shows no write controls for $name', async ({ project }) => {
		const { host } = await board({ project });
		const shown = host.querySelector('app-task-board');
		assert(shown);

		expect(shown.querySelectorAll('li[id^="task-row-"]')).toHaveLength(3);
		expect(shown.querySelector('button, input, [draggable="true"], [data-task]')).toBeNull();
	});
});
