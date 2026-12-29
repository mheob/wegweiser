/* oxlint-disable typescript/prefer-readonly-parameter-types -- test data and requests are mutable */
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { TASKS } from '#/projects/testing/example-project';
import { MyTasksPage } from '#/tasks/my-tasks-page';
import { DONE_TASK, EXAMPLE_MY_TASKS, MY_TASKS } from '#/tasks/testing/example-my-tasks';
import { CHILD_ID } from '#/tasks/testing/example-task';
import { MyPages, textOf } from '#/tasks/testing/my-pages-harness';

const NO_CONTENT = { status: 204, statusText: 'No Content' };
const FORBIDDEN = { status: 403, statusText: 'Forbidden' };
const PAGE = '/meine-aufgaben';

describe(MyTasksPage, () => {
	let pages: MyPages;

	beforeEach(() => {
		pages = new MyPages();
	});

	afterEach(() => {
		document.body.replaceChildren();
	});

	const headings = (): string[] =>
		[...pages.host.querySelectorAll('h2')].map((heading) => textOf(heading));

	/** @returns The names of the tasks by the heading of their group. */
	const groups = (): Record<string, string[]> =>
		Object.fromEntries(
			[...pages.host.querySelectorAll('section')].map((section) => [
				textOf(section.querySelector('h2')),
				[...section.querySelectorAll('[id^="task-link-"]')].map((link) => textOf(link)),
			]),
		);

	const row = (id: string): HTMLElement => pages.element(`task-row-${id}`);
	const has = (id: string): boolean => pages.host.querySelector(`#${id}`) !== null;
	const alerts = (): string =>
		[...pages.host.querySelectorAll('[role="alert"]')].map((alert) => textOf(alert)).join(' ');

	it('groups the open tasks by their date', async () => {
		await pages.open(PAGE);

		expect(groups()).toStrictEqual({
			Anstehend: ['Hecke schneiden', 'Laub entfernen'],
			'Ohne Datum': ['Lampe im Keller tauschen', 'Schlüssel zählen'],
			Überfällig: ['Dachrinne reinigen'],
		});
		expect(headings()).toStrictEqual(['Überfällig', 'Anstehend', 'Ohne Datum']);
	});

	it('shows the project, the date and the parent of a sub-task', async () => {
		await pages.open(PAGE);

		expect(textOf(row(TASKS.gutter))).toContain('15.01.2000 Überfällig');
		expect(textOf(row(CHILD_ID))).toContain('Gartenpflege');
		expect(textOf(row(CHILD_ID))).toContain('Unteraufgabe von „Dachrinne reinigen“');
		expect(textOf(row(TASKS.hedge))).not.toContain('Unteraufgabe von');
	});

	const requested = (): string[] => pages.lists().map(({ request }) => request.url);

	it('asks for more with the filters and keeps the list until the answer is here', async () => {
		await pages.visit(PAGE);

		expect(requested()).toStrictEqual(['/api/my-tasks']);

		await pages.open('/');
		await pages.open(PAGE);
		await pages.click('my-tasks-involved');

		expect(headings()).toHaveLength(3);
		expect(requested()).toStrictEqual(['/api/my-tasks?involved=true']);

		await pages.click('my-tasks-done');

		expect(requested()).toStrictEqual(['/api/my-tasks?involved=true&done=true']);
	});

	it('shows the done ones only with the filter', async () => {
		pages.tasks = [...EXAMPLE_MY_TASKS, DONE_TASK];
		await pages.open(PAGE);

		expect(headings()).not.toContain('Erledigt');

		await pages.click('my-tasks-done');
		await pages.answer();

		expect(headings()).toStrictEqual(['Überfällig', 'Anstehend', 'Ohne Datum', 'Erledigt']);
		expect(groups()['Erledigt']).toStrictEqual(['Rasen mähen']);

		await pages.click('my-tasks-done');

		expect(headings()).not.toContain('Erledigt');
	});

	it('keeps the filters for the next visit, for each person on their own', async () => {
		await pages.open(PAGE);
		await pages.click('my-tasks-done');
		await pages.open('/');
		await pages.visit(PAGE);

		expect(requested()).toContain('/api/my-tasks?done=true');

		pages.session.set(ADMIN_ME);
		await pages.turn();

		expect(requested()).toStrictEqual(['/api/my-tasks']);
	});

	it('offers ticking only with write', async () => {
		await pages.open(PAGE);

		expect(has(`task-check-${MY_TASKS.keys}`)).toBe(true);
		expect(has(`task-check-${MY_TASKS.bulb}`)).toBe(false);
	});

	it('keeps a ticked task until the server agreed and moves the focus on', async () => {
		await pages.open(PAGE);
		await pages.click(`task-check-${TASKS.gutter}`);

		expect(row(TASKS.gutter).getAttribute('aria-busy')).toBe('true');

		pages.change().flush(null, NO_CONTENT);
		await pages.turn();

		expect(has(`task-row-${TASKS.gutter}`)).toBe(false);
		expect(document.activeElement?.id).toBe(`task-check-${TASKS.hedge}`);
		expect(textOf(pages.host.querySelector('[role="status"]'))).toContain(
			'„Dachrinne reinigen“ ist erledigt.',
		);

		pages.tasks = EXAMPLE_MY_TASKS.filter(({ id }) => id !== TASKS.gutter);
		await pages.answer();

		expect(headings()).toStrictEqual(['Anstehend', 'Ohne Datum']);
	});

	it('moves the focus to the link of a task that the person may only read', async () => {
		pages.tasks = EXAMPLE_MY_TASKS.filter(({ id }) =>
			[MY_TASKS.bulb, TASKS.gutter].some((known) => known === id),
		);
		await pages.open(PAGE);
		await pages.click(`task-check-${TASKS.gutter}`);
		pages.change().flush(null, NO_CONTENT);
		await pages.turn();

		expect(document.activeElement?.id).toBe(`task-link-${MY_TASKS.bulb}`);
	});

	it('moves the focus to the title when the last task is ticked off', async () => {
		pages.tasks = EXAMPLE_MY_TASKS.slice(0, 1);
		await pages.open(PAGE);
		await pages.click(`task-check-${TASKS.gutter}`);
		pages.change().flush(null, NO_CONTENT);
		await pages.turn();

		expect(document.activeElement?.id).toBe('my-tasks-title');
		expect(textOf(pages.host)).toContain('Du hast keine offenen Aufgaben.');
	});

	it('moves a ticked task to the done ones with its focus, and back', async () => {
		await pages.open(PAGE);
		await pages.click('my-tasks-done');
		await pages.answer();
		await pages.click(`task-check-${TASKS.gutter}`);

		expect(groups()['Überfällig']).toStrictEqual(['Dachrinne reinigen']);

		pages.change().flush(null, NO_CONTENT);
		await pages.turn();

		expect(groups()['Erledigt']).toStrictEqual(['Dachrinne reinigen']);
		expect(document.activeElement?.id).toBe(`task-check-${TASKS.gutter}`);

		pages.element(`task-check-${TASKS.gutter}`).click();
		await pages.turn();
		pages.change().flush(null, NO_CONTENT);
		await pages.turn();

		expect(groups()['Überfällig']).toStrictEqual(['Dachrinne reinigen']);
	});

	it('shows a refusal, takes the tick back and loads again', async () => {
		await pages.open(PAGE);
		await pages.click(`task-check-${TASKS.gutter}`);
		pages.change().flush({ error: 'forbidden' }, FORBIDDEN);
		await pages.turn();

		expect(alerts()).toContain('„Dachrinne reinigen“: Dafür fehlt dir das Recht.');
		expect(row(TASKS.gutter).querySelector('input')?.checked).toBe(false);
		expect(document.activeElement?.getAttribute('role')).toBe('alert');
		expect(pages.lists()).toHaveLength(1);
	});

	it.each([
		{ answered: 'agreed', body: null, options: NO_CONTENT },
		{ answered: 'refused', body: { error: 'forbidden' }, options: FORBIDDEN },
	])(
		'shows another account nothing of before, with a tick that is $answered later',
		async ({ body, options }) => {
			await pages.open(PAGE);
			await pages.click(`task-check-${TASKS.gutter}`);
			pages.session.set(ADMIN_ME);
			await pages.turn();

			expect(textOf(pages.host)).not.toContain('Dachrinne');

			pages.change().flush(body, options);
			pages.tasks = [];
			await pages.answer();

			expect(textOf(pages.host)).not.toContain('Dachrinne');
			expect(textOf(pages.host)).toContain('Du hast keine offenen Aufgaben.');
		},
	);

	async function leaveWithTick(address: string): Promise<void> {
		await pages.open(PAGE);
		await pages.click(`task-check-${TASKS.gutter}`);
		await pages.visit(address);
	}

	describe('a tick that is refused after leaving', () => {
		it.each(['/', `/aufgaben/${TASKS.hedge}`])('is told on %s', async (address) => {
			await leaveWithTick(address);
			pages.change().flush({ error: 'forbidden' }, FORBIDDEN);
			await pages.answer();

			expect(alerts()).toContain('„Dachrinne reinigen“, Erledigt: nicht gespeichert.');
		});

		it('waits for the next page that can tell it, also when that is a task', async () => {
			await leaveWithTick('/leer');
			pages.change().flush({ error: 'forbidden' }, FORBIDDEN);
			await pages.turn();
			await pages.open(`/aufgaben/${TASKS.hedge}`);

			expect(alerts()).toContain('„Dachrinne reinigen“, Erledigt: nicht gespeichert.');
		});

		it('is not told to another account, nor kept for the first one', async () => {
			await leaveWithTick('/');
			pages.session.set(ADMIN_ME);
			pages.change().flush({ error: 'forbidden' }, FORBIDDEN);
			await pages.answer();

			expect(alerts()).toBe('');

			pages.session.set(BOARD_ME);
			await pages.answer();

			expect(alerts()).toBe('');
		});
	});

	it('does not call the new filter empty while it loads', async () => {
		pages.tasks = [];
		await pages.open(PAGE);
		await pages.click('my-tasks-involved');

		expect(textOf(pages.host)).not.toContain('Du hast keine');
		expect(textOf(pages.host)).toContain('Deine Aufgaben werden geladen.');
	});

	it('does not call the new filter empty when it could not be loaded', async () => {
		pages.tasks = [];
		await pages.open(PAGE);
		await pages.click('my-tasks-involved');
		for (const request of pages.lists()) request.error(new ProgressEvent('error'));
		await pages.turn();

		expect(textOf(pages.host)).not.toContain('Du hast keine');
		expect(alerts()).toContain('Du siehst den letzten Stand.');
	});

	it('says that it loads, and that there is nothing', async () => {
		await pages.visit(PAGE);

		expect(textOf(pages.host)).toContain('Deine Aufgaben werden geladen.');

		pages.tasks = [];
		await pages.answer();

		expect(textOf(pages.host)).toContain('Du hast keine offenen Aufgaben.');
		expect(pages.host.querySelector('section')).toBeNull();
	});

	it('says that nothing matches with the done ones', async () => {
		pages.tasks = [];
		await pages.open(PAGE);
		await pages.click('my-tasks-done');
		await pages.answer();

		expect(textOf(pages.host)).toContain('Du hast keine Aufgaben.');
	});

	it('shows a failed load with a way to try again, and the focus stays in reach', async () => {
		await pages.visit(PAGE);
		for (const request of pages.lists()) request.error(new ProgressEvent('error'));
		await pages.turn();

		expect(alerts()).toContain('Deine Aufgaben konnten nicht geladen werden.');
		expect(textOf(pages.host)).not.toContain('Du hast keine');

		const retry = pages.host.querySelector<HTMLButtonElement>('.load-retry');
		retry?.focus();
		retry?.click();
		await pages.answer();

		expect(alerts()).toBe('');
		expect(headings()).toHaveLength(3);
		expect(document.activeElement?.id).toBe('my-tasks-title');
	});

	it('keeps the last list through a failed load', async () => {
		await pages.open(PAGE);
		await pages.click('my-tasks-involved');
		for (const request of pages.lists()) request.error(new ProgressEvent('error'));
		await pages.turn();

		expect(headings()).toHaveLength(3);
		expect(alerts()).toContain('Du siehst den letzten Stand.');
	});
});
