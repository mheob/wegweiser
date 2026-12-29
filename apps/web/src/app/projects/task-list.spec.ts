/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { MeResponse, ProjectDetail, TaskSummary } from '@wegweiser/shared';
import { afterEach, assert, describe, expect, it, vi } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession, provideFakeSession } from '#/auth/testing/fake-session-store';
import { TaskListComponent } from '#/projects/task-list';
import { EXAMPLE_PROJECT, SECTIONS, TASKS } from '#/projects/testing/example-project';
import { type FakeProjectsApi, provideProjects } from '#/projects/testing/fake-projects-api';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { drag, FakeTransfer, place } from '#/tasks/testing/drag';
import { type FakeTasksApi, provideTasks, type TasksAnswers } from '#/tasks/testing/fake-tasks-api';
import { memoryStorage } from '#/tasks/testing/memory-storage';
import { settled } from '#/tasks/testing/settled';
import { ViewSettings } from '#/tasks/view-settings';

interface Page {
	readonly fixture: ComponentFixture<TaskListComponent>;
	readonly host: HTMLElement;
	readonly tasks: FakeTasksApi;
	readonly projects: FakeProjectsApi;
}

interface Options {
	readonly project?: ProjectDetail;
	readonly me?: MeResponse;
	readonly answers?: TasksAnswers;
	readonly storage?: Storage | null;
}

async function render(options: Options = {}): Promise<Page> {
	const fakes: { tasks?: FakeTasksApi; projects?: FakeProjectsApi } = {};
	TestBed.configureTestingModule({
		providers: [
			provideProjects(undefined, {}, (fake) => {
				fakes.projects = fake;
			}),
			provideTasks(options.answers, (fake) => {
				fakes.tasks = fake;
			}),
			provideFakeSession(options.me ?? BOARD_ME),
			provideRouter([]),
			{
				provide: SETTINGS_STORAGE,
				useValue: options.storage === undefined ? memoryStorage() : options.storage,
			},
		],
	});
	const fixture = TestBed.createComponent(TaskListComponent);
	fixture.componentRef.setInput('project', options.project ?? EXAMPLE_PROJECT);
	const host: unknown = fixture.nativeElement;
	assert(host instanceof HTMLElement);
	// In the document, so elements can have the focus.
	document.body.append(host);
	await fixture.whenStable();
	assert(fakes.tasks && fakes.projects);
	return {
		fixture,
		host,
		projects: fakes.projects,
		tasks: fakes.tasks,
	};
}

const textOf = (element: Element | null | undefined): string =>
	element?.textContent.replaceAll(/\s+/gu, ' ').trim() ?? '';

const names = (host: HTMLElement): string[] =>
	[...host.querySelectorAll('tbody th a')].map((link) => textOf(link));

function byId(host: HTMLElement, id: string): HTMLElement {
	const element = host.querySelector<HTMLElement>(`#${id}`);
	assert(element, `no element ${id}`);
	return element;
}

function field(host: HTMLElement, id: string): HTMLInputElement {
	const element = byId(host, id);
	assert(element instanceof HTMLInputElement);
	return element;
}

const check = (host: HTMLElement, id: string): HTMLInputElement => field(host, `task-check-${id}`);

const row = (host: HTMLElement, id: string): HTMLElement => byId(host, `task-row-${id}`);

async function change(page: Page, settings: Parameters<ViewSettings['change']>[0]): Promise<void> {
	TestBed.inject(ViewSettings).change(settings);
	await page.fixture.whenStable();
}

async function answer(page: Page, call: number, refusal?: 'not_found'): Promise<void> {
	page.tasks.calls[call]?.answer(refusal);
	await settled();
	await page.fixture.whenStable();
}

/**
 * The answer of a reload: the same project with other tasks.
 *
 * @param page - The rendered list.
 * @param tasks - The tasks the load answers.
 */
async function arrive(page: Page, tasks: ProjectDetail['tasks']): Promise<void> {
	page.fixture.componentRef.setInput('project', { ...EXAMPLE_PROJECT, tasks });
	await page.fixture.whenStable();
}

/**
 * @returns The tasks of the example, taken apart for the loads of a spec.
 */
function exampleTasks(): readonly [TaskSummary, TaskSummary, TaskSummary, TaskSummary] {
	const [gutter, hedge, contractor, lawn] = EXAMPLE_PROJECT.tasks;
	return [gutter, hedge, contractor, lawn];
}

const completed = (...ids: string[]): ProjectDetail['tasks'] =>
	EXAMPLE_PROJECT.tasks.map((task) =>
		ids.includes(task.id) ? { ...task, completedAt: '2027-01-05T10:00:00.000Z' } : task,
	);

async function openMove(page: Page, id: string): Promise<HTMLElement> {
	byId(page.host, `task-move-${id}`).click();
	await page.fixture.whenStable();
	return byId(page.host, `task-move-menu-${id}`);
}

const menuButtons = (menu: HTMLElement): string[] =>
	[...menu.querySelectorAll('button')].map((button) => textOf(button));

function press(menu: HTMLElement, label: string): void {
	const button = [...menu.querySelectorAll('button')].find((entry) => textOf(entry) === label);
	assert(button, `no button ${label}`);
	button.click();
}

/**
 * Drags a task by its grip onto another row or section; every row is 100 high, in the order shown.
 *
 * @param page - The rendered list.
 * @param id - The dragged task.
 * @param onto - Where it is dropped, and at which height.
 * @param onto.target - The id of the element.
 * @param onto.clientY - The height of the pointer.
 */
async function dragTask(
	page: Page,
	id: string,
	onto: { readonly target: string; readonly clientY: number },
): Promise<void> {
	for (const [index, entry] of [...page.host.querySelectorAll('[data-task]')].entries()) {
		place(entry, index * 100, 100);
	}
	const transfer = new FakeTransfer();
	const grip = row(page.host, id).querySelector('[data-drag-grip]');
	assert(grip);
	drag(grip, 'dragstart', { transfer });
	await page.fixture.whenStable();
	const target = byId(page.host, onto.target);
	drag(target, 'dragover', { clientY: onto.clientY, transfer });
	drag(target, 'drop', { clientY: onto.clientY, transfer });
	drag(grip, 'dragend', { transfer });
	await page.fixture.whenStable();
}

const moves = (page: Page): unknown[] => page.tasks.calls.map((call) => call.args);

describe(TaskListComponent, () => {
	afterEach(() => {
		document.body.replaceChildren();
		vi.useRealTimers();
	});

	it('shows the sections in order with their open tasks', async () => {
		const { host } = await render();

		expect([...host.querySelectorAll('h2')].map((heading) => textOf(heading))).toStrictEqual([
			'Zu erledigen',
			'In Arbeit',
			'Erledigt',
		]);
		expect(names(host)).toStrictEqual([
			'Dachrinne reinigen',
			'Hecke schneiden',
			'Angebot Gärtner einholen',
		]);
		expect(host.querySelector('tbody th a')?.getAttribute('href')).toBe(
			`/aufgaben/${TASKS.gutter}`,
		);
		expect(textOf(row(host, TASKS.gutter))).toMatch(/1 von 3 Unteraufgaben.*Hoch.*Beirat/u);
		expect(host.querySelectorAll('table.wg-table.wg-table--stack')).toHaveLength(2);
	});

	it('marks an overdue open task with icon and word, not one due today', async () => {
		// Shortly after midnight in Berlin, still the day before in UTC.
		vi.useFakeTimers({ now: new Date('2027-01-07T23:30:00Z'), toFake: ['Date'] });
		const [overdue, other] = exampleTasks();
		const { host } = await render({
			project: {
				...EXAMPLE_PROJECT,
				tasks: [
					{ ...overdue, due: '2027-01-07' },
					{ ...other, due: '2027-01-08' },
				],
			},
		});
		const chip = row(host, TASKS.gutter).querySelector('.wg-chip--danger');

		expect(textOf(chip)).toBe('Überfällig');
		expect(chip?.querySelector('use')?.getAttribute('href')).toBe('icons.svg#clock');
		expect(textOf(row(host, TASKS.gutter))).toContain('07.01.2027');
		expect(row(host, TASKS.hedge).querySelector('.wg-chip--danger')).toBeNull();
	});

	it('marks a responsible person who may not be chosen, with icon and word', async () => {
		const { host } = await render();
		const cell = row(host, TASKS.contractor);

		expect(textOf(cell)).toContain('Max Muster Nicht mehr wählbar');
		expect(textOf(cell)).toContain('Gelöschte Person Nicht mehr wählbar');
		expect(cell.querySelectorAll('use[href="icons.svg#warning"]')).toHaveLength(2);
		expect(textOf(row(host, TASKS.hedge))).not.toContain('Nicht mehr wählbar');
	});

	it('filters by done, all and only mine, which includes my roles', async () => {
		const page = await render();
		await change(page, { show: 'done' });

		expect(names(page.host)).toStrictEqual(['Rasen mähen']);
		expect(textOf(row(page.host, TASKS.lawn).querySelector('.wg-chip'))).toBe('Erledigt');

		await change(page, { show: 'all' });

		expect(names(page.host)).toHaveLength(4);

		await change(page, { onlyMine: true, show: 'open' });

		expect(names(page.host)).toStrictEqual(['Dachrinne reinigen', 'Hecke schneiden']);
	});

	it('takes the choice from the controls', async () => {
		const [first, second] = exampleTasks();
		const page = await render({
			project: {
				...EXAMPLE_PROJECT,
				tasks: [
					{ ...first, name: 'Zaun streichen' },
					{ ...second, name: 'Abfluss prüfen' },
				],
			},
		});
		const select = byId(page.host, 'task-sort');
		assert(select instanceof HTMLSelectElement);

		expect(names(page.host)).toStrictEqual(['Zaun streichen', 'Abfluss prüfen']);

		select.value = 'name';
		select.dispatchEvent(new Event('change'));
		await page.fixture.whenStable();

		expect(names(page.host)).toStrictEqual(['Abfluss prüfen', 'Zaun streichen']);
		expect(TestBed.inject(ViewSettings).current().sort).toBe('name');
	});

	it('works with the defaults when the storage is blocked', async () => {
		const { host } = await render({ storage: null });

		expect(names(host)).toHaveLength(3);
	});

	it('completes each ticked task and drops it only once the server agreed', async () => {
		const page = await render({ answers: { hold: true } });
		check(page.host, TASKS.gutter).click();
		check(page.host, TASKS.hedge).click();
		await page.fixture.whenStable();

		// A second click while the first is on its way sends nothing.
		check(page.host, TASKS.gutter).click();
		await page.fixture.whenStable();

		expect(page.tasks.calls.map((call) => [call.method, ...call.args])).toStrictEqual([
			['complete', TASKS.gutter],
			['complete', TASKS.hedge],
		]);
		expect({
			busy: row(page.host, TASKS.gutter).getAttribute('aria-busy'),
			checked: check(page.host, TASKS.gutter).checked,
			rows: names(page.host).length,
		}).toStrictEqual({ busy: 'true', checked: true, rows: 3 });

		await answer(page, 0);

		// A reload that is older than the second write does not bring the first task back.
		await arrive(page, completed(TASKS.gutter));

		expect(names(page.host)).toStrictEqual(['Hecke schneiden', 'Angebot Gärtner einholen']);
		expect(check(page.host, TASKS.hedge).checked).toBe(true);

		await answer(page, 1);
		await arrive(page, completed(TASKS.gutter));
		await arrive(page, completed(TASKS.gutter, TASKS.hedge));

		expect(names(page.host)).toStrictEqual(['Angebot Gärtner einholen']);
	});

	it('reopens a done task', async () => {
		const page = await render();
		await change(page, { show: 'done' });
		check(page.host, TASKS.lawn).click();
		await page.fixture.whenStable();

		expect(page.tasks.calls.map((call) => call.method)).toStrictEqual(['reopen']);
		expect(names(page.host)).toStrictEqual([]);
	});

	it('keeps a task reopened when the load from before reopening arrives', async () => {
		const page = await render({ answers: { hold: true } });
		await change(page, { show: 'all' });
		check(page.host, TASKS.gutter).click();
		await answer(page, 0);
		check(page.host, TASKS.gutter).click();
		await answer(page, 1);
		await arrive(page, completed(TASKS.gutter));

		expect(check(page.host, TASKS.gutter).checked).toBe(false);

		await arrive(page, [...EXAMPLE_PROJECT.tasks]);

		expect(check(page.host, TASKS.gutter).checked).toBe(false);
	});

	it('moves the focus to the next task when the ticked one leaves the view', async () => {
		const page = await render({ answers: { hold: true } });
		check(page.host, TASKS.gutter).focus();
		check(page.host, TASKS.gutter).click();
		await answer(page, 0);

		expect(document.activeElement).toBe(check(page.host, TASKS.hedge));

		check(page.host, TASKS.hedge).click();
		byId(page.host, `task-link-${TASKS.contractor}`).focus();
		await answer(page, 1);

		expect(document.activeElement).toBe(byId(page.host, `task-link-${TASKS.contractor}`));
	});

	it('falls back to the field for a new task when no task is left', async () => {
		const [only] = exampleTasks();
		const page = await render({ project: { ...EXAMPLE_PROJECT, tasks: [only] } });
		check(page.host, TASKS.gutter).focus();
		check(page.host, TASKS.gutter).click();
		await page.fixture.whenStable();
		await page.fixture.whenStable();

		expect(document.activeElement).toBe(byId(page.host, `task-new-${SECTIONS.todo}`));
	});

	it('says what was refused, loads again and leaves the task open', async () => {
		const page = await render({ answers: { hold: true } });
		check(page.host, TASKS.gutter).click();
		await answer(page, 0, 'not_found');
		const alert = page.host.querySelector('[role="alert"]');

		expect(textOf(alert)).toMatch(/Dachrinne reinigen.*Das gibt es nicht mehr\./u);
		expect(document.activeElement).toBe(alert);
		expect({
			checked: check(page.host, TASKS.gutter).checked,
			reloads: page.projects.reloads,
			rows: names(page.host).length,
		}).toStrictEqual({ checked: false, reloads: 1, rows: 3 });
	});

	it('leaves the focus in the field for a new task when something is refused', async () => {
		const page = await render({ answers: { hold: true } });
		check(page.host, TASKS.gutter).click();
		const input = field(page.host, `task-new-${SECTIONS.todo}`);
		input.focus();
		await answer(page, 0, 'not_found');

		expect(page.host.querySelector('[role="alert"]')).not.toBeNull();
		expect(document.activeElement).toBe(input);
	});

	it('adds a task with its name and Enter, keeps the order and clears the field', async () => {
		const page = await render({ answers: { hold: true } });
		const input = field(page.host, `task-new-${SECTIONS.done}`);
		const submit = async (name: string): Promise<void> => {
			input.value = name;
			input.form?.requestSubmit();
			await page.fixture.whenStable();
		};
		await submit('  Laub rechen ');
		await submit('Schnee schieben');

		expect(input.value).toBe('');
		expect(page.tasks.calls).toHaveLength(1);

		await answer(page, 0);

		expect(page.tasks.calls.map((call) => call.args)).toStrictEqual([
			[EXAMPLE_PROJECT.id, { name: 'Laub rechen', sectionId: SECTIONS.done }],
			[EXAMPLE_PROJECT.id, { name: 'Schnee schieben', sectionId: SECTIONS.done }],
		]);
	});

	it('does not send queued new tasks once another account is signed in', async () => {
		const page = await render({ answers: { hold: true } });
		const input = field(page.host, `task-new-${SECTIONS.todo}`);
		for (const name of ['Laub rechen', 'Schnee schieben']) {
			input.value = name;
			input.form?.requestSubmit();
			// oxlint-disable-next-line no-await-in-loop -- one after the other
			await page.fixture.whenStable();
		}
		const session: unknown = TestBed.inject(SessionStore);
		assert(session instanceof FakeSession);
		session.set(ADMIN_ME);
		await answer(page, 0);

		expect(page.tasks.calls).toHaveLength(1);
	});

	it('asks for a name, and gives a refused one back', async () => {
		const page = await render({ answers: { refuse: 'not_found' } });
		const input = field(page.host, `task-new-${SECTIONS.todo}`);
		input.form?.requestSubmit();
		await page.fixture.whenStable();

		expect(input.getAttribute('aria-invalid')).toBe('true');
		expect(page.tasks.calls).toHaveLength(0);

		input.value = 'Laub rechen';
		input.form?.requestSubmit();
		await page.fixture.whenStable();
		await page.fixture.whenStable();

		expect(input.value).toBe('Laub rechen');
		expect(textOf(page.host.querySelector('[role="alert"]'))).toContain('Laub rechen');
	});

	it('keeps every refused name in view when several new tasks fail', async () => {
		const page = await render({ answers: { hold: true } });
		const input = field(page.host, `task-new-${SECTIONS.todo}`);
		input.value = 'Laub rechen';
		input.form?.requestSubmit();
		await page.fixture.whenStable();
		input.value = 'Schnee schieben';
		input.form?.requestSubmit();
		await page.fixture.whenStable();
		await answer(page, 0, 'not_found');
		await answer(page, 1, 'not_found');

		expect(
			[...page.host.querySelectorAll('[role="alert"] p')].map((text) => textOf(text)),
		).toStrictEqual([
			expect.stringContaining('Laub rechen'),
			expect.stringContaining('Schnee schieben'),
		]);
	});

	it('says when a new task is hidden by the filter', async () => {
		const page = await render();
		await change(page, { onlyMine: true });
		const input = field(page.host, `task-new-${SECTIONS.todo}`);
		input.value = 'Laub rechen';
		input.form?.requestSubmit();
		await page.fixture.whenStable();
		await page.fixture.whenStable();

		expect(textOf(page.host.querySelector('[role="status"]'))).toContain('Filter');
	});

	it('offers up and down among the visible tasks, one menu at a time', async () => {
		const page = await render();
		const first = await openMove(page, TASKS.gutter);

		expect(menuButtons(first)).toStrictEqual([
			'Nach unten',
			'In den Abschnitt In Arbeit',
			'In den Abschnitt Erledigt',
		]);

		await openMove(page, TASKS.hedge);

		expect(page.host.querySelector(`#task-move-menu-${TASKS.gutter}`)).toBeNull();
	});

	it('moves once until the new order is loaded, and keeps the focus on the task', async () => {
		const page = await render({ answers: { hold: true } });
		const moveButton = (): HTMLElement => byId(page.host, `task-move-${TASKS.hedge}`);
		press(await openMove(page, TASKS.hedge), 'Nach oben');
		await page.fixture.whenStable();

		expect(document.activeElement).toBe(moveButton());

		// A second move now would be computed from the old order.
		press(await openMove(page, TASKS.gutter), 'Nach unten');
		await page.fixture.whenStable();

		expect(page.tasks.calls.map((call) => call.args)).toStrictEqual([[TASKS.hedge, { index: 0 }]]);

		await answer(page, 0);
		const [gutter, hedge, contractor, lawn] = exampleTasks();
		await arrive(page, [hedge, gutter, contractor, lawn]);

		expect(document.activeElement).toBe(moveButton());

		press(byId(page.host, `task-move-menu-${TASKS.gutter}`), 'Nach oben');
		await page.fixture.whenStable();

		expect(page.tasks.calls).toHaveLength(2);
	});

	it('moves to the end of another section and keeps the focus on the task', async () => {
		const page = await render();
		press(await openMove(page, TASKS.hedge), 'In den Abschnitt In Arbeit');
		await page.fixture.whenStable();

		expect(page.tasks.calls.map((call) => call.args)).toStrictEqual([
			[TASKS.hedge, { index: 2, sectionId: SECTIONS.progress }],
		]);

		const [gutter, hedge, contractor, lawn] = exampleTasks();
		await arrive(page, [gutter, contractor, lawn, { ...hedge, sectionId: SECTIONS.progress }]);

		expect(document.activeElement).toBe(byId(page.host, `task-move-${TASKS.hedge}`));
	});

	it.each([
		{ name: 'does not show the expected place', tasks: EXAMPLE_PROJECT.tasks },
		{
			name: 'no longer has the task',
			tasks: EXAMPLE_PROJECT.tasks.filter(({ id }) => id !== TASKS.hedge),
		},
	])('allows the next move when the load after a move $name', async ({ tasks }) => {
		const page = await render();
		press(await openMove(page, TASKS.hedge), 'Nach oben');
		await settled();
		await arrive(page, [...tasks]);
		press(await openMove(page, TASKS.gutter), 'In den Abschnitt In Arbeit');
		await page.fixture.whenStable();

		expect(page.tasks.calls).toHaveLength(2);
	});

	it('closes the move menu with Escape and returns the focus', async () => {
		const page = await render();
		const menu = await openMove(page, TASKS.hedge);
		menu
			.querySelector('button')
			?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
		await page.fixture.whenStable();

		expect(page.host.querySelector(`#task-move-menu-${TASKS.hedge}`)).toBeNull();
		expect(document.activeElement).toBe(byId(page.host, `task-move-${TASKS.hedge}`));
	});

	it('offers no up or down when sorted, only the other sections', async () => {
		const page = await render();
		await change(page, { sort: 'name' });

		expect(menuButtons(await openMove(page, TASKS.hedge))).toStrictEqual([
			'In den Abschnitt In Arbeit',
			'In den Abschnitt Erledigt',
		]);
	});

	it('moves a task dragged before another one to that place', async () => {
		const page = await render();
		await dragTask(page, TASKS.hedge, { clientY: 10, target: `task-row-${TASKS.gutter}` });

		expect(moves(page)).toStrictEqual([[TASKS.hedge, { index: 0 }]]);
	});

	it('moves a task dragged into another section', async () => {
		const page = await render();
		await dragTask(page, TASKS.gutter, { clientY: 210, target: `task-row-${TASKS.contractor}` });

		expect(moves(page)).toStrictEqual([[TASKS.gutter, { index: 0, sectionId: SECTIONS.progress }]]);
	});

	it('changes only the section by dragging when sorted', async () => {
		const page = await render();
		await change(page, { sort: 'name' });
		await dragTask(page, TASKS.hedge, { clientY: 110, target: `section-${SECTIONS.todo}` });

		expect(moves(page)).toStrictEqual([]);

		await dragTask(page, TASKS.hedge, { clientY: 210, target: `section-${SECTIONS.progress}` });

		// The end, after the done task that is not shown.
		expect(moves(page)).toStrictEqual([[TASKS.hedge, { index: 2, sectionId: SECTIONS.progress }]]);
	});

	it('does nothing for a drop while a move is running', async () => {
		const page = await render({ answers: { hold: true } });
		await dragTask(page, TASKS.hedge, { clientY: 10, target: `task-row-${TASKS.gutter}` });
		await dragTask(page, TASKS.gutter, { clientY: 210, target: `task-row-${TASKS.contractor}` });

		expect(page.tasks.calls).toHaveLength(1);
	});

	it('says that a dragged task is gone and loads again', async () => {
		const page = await render({ answers: { hold: true } });
		await dragTask(page, TASKS.hedge, { clientY: 10, target: `task-row-${TASKS.gutter}` });
		await answer(page, 0, 'not_found');

		expect(textOf(page.host.querySelector('[role="alert"]'))).toMatch(
			/Hecke schneiden.*Das gibt es nicht mehr\./u,
		);
		expect(page.projects.reloads).toBe(1);
	});

	it.each([
		{ name: 'read', project: { ...EXAMPLE_PROJECT, level: 'read' as const } },
		{ name: 'archived', project: { ...EXAMPLE_PROJECT, archived: true, level: 'manage' as const } },
	])('shows no write controls for $name', async ({ project }) => {
		const { host } = await render({ project });

		expect(names(host)).toHaveLength(3);
		expect(host.querySelector('input[type="checkbox"][id^="task-check"]')).toBeNull();
		expect(host.querySelector('[id^="task-new-"]')).toBeNull();
		expect(host.querySelector('[id^="task-move-"]')).toBeNull();
		expect(host.querySelector('[draggable="true"], [data-task]')).toBeNull();
	});
});
