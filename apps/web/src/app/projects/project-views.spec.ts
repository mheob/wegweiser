/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { ProjectPage } from '#/projects/project-page';
import { TASKS } from '#/projects/testing/example-project';
import {
	answer,
	byId,
	check,
	openMove,
	type Page,
	press,
	render,
	textOf,
} from '#/projects/testing/project-page-harness';
import { memoryStorage } from '#/tasks/testing/memory-storage';

async function pressKey(page: Page, key: string): Promise<void> {
	document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key }));
	await page.fixture.whenStable();
}

async function show(page: Page, view: 'board' | 'list'): Promise<void> {
	byId(page.host, `view-tab-${view}`).click();
	await page.fixture.whenStable();
}

const tabs = (host: HTMLElement): unknown[] =>
	[...host.querySelectorAll('[role="tab"]')].map((tab) => [
		textOf(tab),
		tab.getAttribute('aria-selected'),
		tab.getAttribute('tabindex'),
	]);

describe('the views of a ProjectPage', () => {
	afterEach(() => {
		document.body.replaceChildren();
	});

	it('offers list and board as tabs of one panel', async () => {
		const page = await render();
		const panel = page.host.querySelector('[role="tabpanel"]');

		expect(page.fixture.componentInstance).toBeInstanceOf(ProjectPage);
		expect(tabs(page.host)).toStrictEqual([
			['Liste', 'true', '0'],
			['Board', 'false', '-1'],
		]);
		expect(byId(page.host, 'view-tab-list').getAttribute('aria-controls')).toBe(panel?.id);
		expect(panel?.getAttribute('aria-labelledby')).toBe('view-tab-list');
	});

	it('shows the board in the same panel', async () => {
		const page = await render();
		const panel = page.host.querySelector('[role="tabpanel"]');
		await show(page, 'board');

		expect(tabs(page.host)).toStrictEqual([
			['Liste', 'false', '-1'],
			['Board', 'true', '0'],
		]);
		expect(panel?.getAttribute('aria-labelledby')).toBe('view-tab-board');
		expect(page.host.querySelector('app-task-list')).toBeNull();
		expect(page.host.querySelector('app-task-board')).not.toBeNull();
	});

	it.each([
		{ end: 'board', key: 'ArrowRight', start: 'list' },
		{ end: 'list', key: 'ArrowRight', start: 'board' },
		{ end: 'board', key: 'ArrowLeft', start: 'list' },
		{ end: 'list', key: 'Home', start: 'board' },
		{ end: 'board', key: 'End', start: 'list' },
	] as const)('goes with $key from $start to $end', async ({ end, key, start }) => {
		const page = await render({ view: start });
		byId(page.host, `view-tab-${start}`).focus();
		await pressKey(page, key);

		expect(document.activeElement).toBe(byId(page.host, `view-tab-${end}`));
		expect(page.host.querySelector(`app-task-${end}`)).not.toBeNull();
	});

	it('keeps the chosen view for the person', async () => {
		const storage = memoryStorage();
		const key = `wg.taskView.${BOARD_ME.id}`;
		const page = await render({ storage });
		await show(page, 'board');

		expect(storage.getItem(key)).toContain('"view":"board"');
	});

	it('keeps a running tick, its notice and a refusal when the view changes', async () => {
		const page = await render({ answers: { hold: true } });
		check(page.host, TASKS.gutter).click();
		check(page.host, TASKS.hedge).click();
		await page.fixture.whenStable();
		await show(page, 'board');

		expect(check(page.host, TASKS.gutter).checked).toBe(true);

		await answer(page, 0);
		await answer(page, 1, 'not_found');

		expect(page.host.querySelector(`#task-row-${TASKS.gutter}`)).toBeNull();
		expect(check(page.host, TASKS.hedge).checked).toBe(false);

		await show(page, 'list');

		expect(textOf(page.host.querySelector('[role="alert"]'))).toContain('Hecke schneiden');
		expect(textOf(page.host.querySelector('[role="status"]'))).toContain('Dachrinne reinigen');
	});

	it.each([
		{ next: 'board', start: 'list' },
		{ next: 'list', start: 'board' },
	] as const)(
		'moves the focus on in the $next when a tick of the $start settles',
		async ({ next, start }) => {
			const page = await render({ answers: { hold: true }, view: start });
			check(page.host, TASKS.gutter).click();
			await page.fixture.whenStable();
			await show(page, next);
			check(page.host, TASKS.gutter).focus();
			await answer(page, 0);

			expect(page.host.querySelector(`#task-row-${TASKS.gutter}`)).toBeNull();
			expect(document.activeElement).toBe(check(page.host, TASKS.hedge));
		},
	);

	it('leaves keys with a modifier to the browser', async () => {
		const page = await render();
		byId(page.host, 'view-tab-list').focus();
		const events = (['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const).map(
			(modifier) =>
				new KeyboardEvent('keydown', {
					bubbles: true,
					cancelable: true,
					key: 'ArrowRight',
					[modifier]: true,
				}),
		);
		for (const event of events) document.activeElement?.dispatchEvent(event);
		await page.fixture.whenStable();

		expect(events.map((event) => event.defaultPrevented)).not.toContain(true);
		expect(page.host.querySelector('app-task-list')).not.toBeNull();
	});

	it('keeps a running move when the view changes', async () => {
		const page = await render({ answers: { hold: true } });
		press(await openMove(page, TASKS.gutter), 'Nach unten');
		await show(page, 'board');
		press(await openMove(page, TASKS.hedge), 'Nach oben');

		expect(page.tasks.calls).toHaveLength(1);

		// The list that sent it is gone: its answer must not fail.
		await answer(page, 0);

		expect(textOf(page.host.querySelector('[role="status"]'))).toContain('Dachrinne reinigen');
	});

	it('starts afresh when the page goes on to another project', async () => {
		const page = await render({ answers: { refuse: 'not_found' } });
		check(page.host, TASKS.gutter).click();
		await answer(page, 0);

		expect(page.host.querySelector('[role="alert"]')).not.toBeNull();

		page.fixture.componentRef.setInput('projectId', '5d2f6a0c-8a3e-4b6e-8f0a-2b1c9d7e4f22');
		await page.fixture.whenStable();

		expect(page.host.querySelector('[role="alert"]')).toBeNull();
	});
});
