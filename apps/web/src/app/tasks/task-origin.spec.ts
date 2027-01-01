/* oxlint-disable typescript/prefer-readonly-parameter-types -- test data and requests are mutable */
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { API_PATHS } from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { ProjectsApi } from '#/projects/projects-api';
import { EXAMPLE_PROJECT, TASKS } from '#/projects/testing/example-project';
import { EXAMPLE_PROVIDER } from '#/providers/testing/example-providers';
import { FieldFilters } from '#/tasks/field-filters';
import { LostSaves } from '#/tasks/lost-saves';
import { originOf } from '#/tasks/task-origin';
import { EXAMPLE_MY_TASKS, exampleMyTask } from '#/tasks/testing/example-my-tasks';
import { CHILD_ID } from '#/tasks/testing/example-task';
import { MyPages, textOf } from '#/tasks/testing/my-pages-harness';

const PROVIDER = `/dienstleister/${EXAMPLE_PROVIDER.id}`;
const LINK = `task-link-${TASKS.gutter}`;
const PROJECT = `/projekte/${EXAMPLE_PROJECT.id}`;
const NO_CONTENT = { status: 204, statusText: 'No Content' };

/* The test DOM has no modal dialogs. */
function showDialog(this: HTMLDialogElement): void {
	this.open = true;
}

function hideDialog(this: HTMLDialogElement): void {
	this.open = false;
}

describe('a task opened from a page', () => {
	let pages: MyPages;

	beforeEach(() => {
		pages = new MyPages();
	});

	afterEach(() => {
		document.body.replaceChildren();
	});

	async function openFrom(page: string): Promise<void> {
		await pages.open(page);
		await pages.click(LINK);
		await pages.answer();

		expect(pages.url).toBe(`/aufgaben/${TASKS.gutter}`);
	}

	async function close(): Promise<void> {
		await pages.click('task-panel-close');
		await pages.answer();
	}

	function typeName(name: string): void {
		const field = pages.element('task-name');
		assert(field instanceof HTMLInputElement);
		field.value = name;
		field.dispatchEvent(new Event('input'));
	}

	it.each(['/', '/meine-aufgaben', PROVIDER])(
		'returns to %s with the focus on its link',
		async (page) => {
			await openFrom(page);
			await close();

			expect(pages.url).toBe(page);
			expect(document.activeElement?.id).toBe(LINK);

			// A load that puts it in another place keeps the focus there.
			pages.tasks = [
				...EXAMPLE_MY_TASKS.slice(1, 4),
				exampleMyTask(TASKS.gutter, 'Dachrinne reinigen'),
			];
			TestBed.inject(ProjectsApi).reload();
			await pages.answer();

			expect(document.activeElement?.id).toBe(LINK);
		},
	);

	it.each([
		{ page: '/', title: 'next-tasks-title' },
		{ page: '/meine-aufgaben', title: 'my-tasks-title' },
		{ page: PROVIDER, title: 'provider-tasks-title' },
	])('goes to a heading of $page when the task is not there any more', async ({ page, title }) => {
		await openFrom(page);
		pages.tasks = EXAMPLE_MY_TASKS.filter(({ id }) => id !== TASKS.gutter);
		await close();

		expect(document.activeElement?.id).toBe(title);
	});

	it('returns from a sub-task that was opened in the panel, to the first link', async () => {
		await openFrom('/meine-aufgaben');
		await pages.click(`subtask-link-${CHILD_ID}`);
		await pages.answer();

		expect(pages.url).toBe(`/aufgaben/${CHILD_ID}`);

		await close();

		expect(pages.url).toBe('/meine-aufgaben');
		expect(document.activeElement?.id).toBe(LINK);
	});

	it('returns to the project from a task of the list beside it', async () => {
		await openFrom('/meine-aufgaben');
		await pages.click(`task-link-${TASKS.hedge}`);
		await pages.answer();
		await close();

		expect(pages.url).toBe(PROJECT);
	});

	it('opens a sub-task that a filter found, and returns the focus to its link', async () => {
		const id = '99999999-0000-4000-8000-000000000001';
		const value = { field: id, type: 'text' as const, value: 'Dach' };
		const found = { completedAt: null, id: CHILD_ID, name: 'Laub entfernen', values: [value] };
		const [gutter, ...others] = EXAMPLE_PROJECT.tasks;
		pages.project = {
			...EXAMPLE_PROJECT,
			fields: [{ id, name: 'Ort', options: [], type: 'text' }],
			tasks: [{ ...gutter, subtaskValues: [found] }, ...others],
		};
		await pages.open(PROJECT);
		TestBed.inject(FieldFilters).set(EXAMPLE_PROJECT.id, id, { kind: 'contains', text: 'Dach' });
		await pages.turn();
		pages.element(`task-found-${CHILD_ID}`).focus();
		await pages.click(`task-found-${CHILD_ID}`);
		await pages.answer();

		expect(document.activeElement?.id).toBe('task-panel-title');

		await close();

		expect(pages.url).toBe(PROJECT);
		expect(document.activeElement?.id).toBe(`task-found-${CHILD_ID}`);
	});

	it('does not take the focus on a later visit', async () => {
		await openFrom('/meine-aufgaben');
		await pages.open(PROJECT);
		await pages.open('/meine-aufgaben');

		expect(document.activeElement?.id).not.toBe(LINK);
	});

	it('returns after deleting the task', async () => {
		await openFrom('/meine-aufgaben');
		HTMLDialogElement.prototype.showModal = showDialog;
		HTMLDialogElement.prototype.close = hideDialog;
		await pages.click('task-delete');
		await pages.click('task-delete-confirm');
		pages.tasks = [];
		pages.change().flush(null, NO_CONTENT);
		await pages.answer();

		expect(pages.url).toBe('/meine-aufgaben');
		expect(document.activeElement?.id).toBe('my-tasks-title');
	});

	it.each([
		'/einstellungen',
		'https://example.org',
		'/meine-aufgaben/',
		'/dienstleister',
		'/dienstleister/abc',
		`${PROVIDER}/..`,
		`https://example.org${PROVIDER}`,
		undefined,
	])('ignores %s as the page to return to', async (from) => {
		await pages.open('/');
		await TestBed.inject(Router).navigateByUrl(`/aufgaben/${TASKS.gutter}`, { state: { from } });
		await pages.answer();
		await close();

		expect(pages.url).toBe(PROJECT);
		expect(originOf({ from })).toBeNull();
	});

	it.each(['/', '/meine-aufgaben', PROVIDER])(
		'says on %s what could not be saved after closing, and only once',
		async (page) => {
			await openFrom(page);
			typeName('Rinne');
			await pages.click('task-panel-close');
			pages.change().flush({ error: 'forbidden' }, { status: 403, statusText: 'No' });
			await pages.answer();

			expect(textOf(pages.host)).toContain('Dafür fehlt dir das Recht.');
			expect(textOf(pages.host)).toContain('Deine Eingabe: Rinne');

			await pages.open(PROJECT);

			expect(textOf(pages.host)).not.toContain('Rinne');
		},
	);

	it('keeps a text that was refused before closing', async () => {
		await openFrom('/meine-aufgaben');
		typeName('Rinne');
		pages.element('task-name').dispatchEvent(new Event('blur'));
		await pages.turn();
		pages.change().flush({ error: 'request_failed' }, { status: 500, statusText: 'No' });
		await pages.answer();
		await close();

		expect(textOf(pages.host)).toContain('Deine Eingabe: Rinne');
	});

	it('drops what was seen when the next task opens, not what waits for another account', async () => {
		const saves = TestBed.inject(LostSaves);
		const entry = { code: 'forbidden', field: 'Erledigt', text: '' } as const;
		await pages.open('/meine-aufgaben');
		saves.add({ ...entry, account: ADMIN_ME.id, name: 'Zaun' });
		await openFrom('/meine-aufgaben');
		saves.add({ ...entry, account: BOARD_ME.id, name: 'Rinne' });
		await pages.turn();

		expect(textOf(pages.host)).toContain('„Rinne“');

		await pages.click(`task-link-${TASKS.hedge}`);
		await pages.answer();

		expect(textOf(pages.host)).not.toContain('„Rinne“');

		pages.session.set(ADMIN_ME);
		await pages.answer();

		expect(textOf(pages.host)).toContain('„Zaun“');
	});

	it('does not tell another account what was not saved', async () => {
		await openFrom('/meine-aufgaben');
		typeName('Rinne');
		await pages.click('task-panel-close');
		pages.http
			.expectOne({ method: 'PATCH', url: `${API_PATHS.tasks}/${TASKS.gutter}` })
			.flush({ error: 'forbidden' }, { status: 403, statusText: 'No' });
		await pages.answer();
		pages.session.set(ADMIN_ME);
		await pages.answer();

		expect(textOf(pages.host)).not.toContain('Rinne');
	});
});
