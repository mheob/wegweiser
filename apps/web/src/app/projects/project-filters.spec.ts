/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
	API_PATHS,
	type ListedTask,
	type ListField,
	type ListValue,
	type ProjectDetail,
	type SubtaskValues,
} from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { I18n } from '#/i18n/i18n';
import { ActiveFiltersComponent } from '#/projects/active-filters';
import { FilterFormComponent } from '#/projects/filter-form';
import { EXAMPLE_PROJECT, SECTIONS, TASKS } from '#/projects/testing/example-project';
import { ALL_FIELDS, projectWith } from '#/projects/testing/fields-project';
import {
	byId,
	change,
	dragTask,
	field,
	moves,
	openMove,
	type Page,
	press,
	render,
	reopen,
	row,
	textOf,
} from '#/projects/testing/project-page-harness';
import { ProvidersApi } from '#/providers/providers-api';
import { EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';
import type { FieldFilter } from '#/tasks/field-filter';
import { FieldFilters } from '#/tasks/field-filters';
import { FIELDS, valueOf } from '#/tasks/testing/example-fields';
import { settled } from '#/tasks/testing/settled';

const GUTTER = 'Dachrinne reinigen';
const HEDGE = 'Hecke schneiden';
const CONTRACTOR = 'Angebot Gärtner einholen';
const OTHER_PROJECT = '5d2f6a0c-8a3e-4b6e-8f0a-2b1c9d7e4f22';
const HIDDEN = 'aber durch den Filter ausgeblendet';
const LINE = 'app-active-filters';

/**
 * @param host - The page.
 * @returns The names of the tasks that are shown, in the list or on the board.
 */
const names = (host: HTMLElement): string[] =>
	[...host.querySelectorAll('[id^="task-link-"]')].map((link) => textOf(link));

const entries = (host: HTMLElement): string[] =>
	[...host.querySelectorAll('[id^="task-filter-entry-"]')].map((entry) => textOf(entry));

/**
 * @param host - The page.
 * @returns What the live region of the line says.
 */
const said = (host: HTMLElement): string => textOf(host.querySelector(`${LINE} [role="status"]`));

const errors = (host: HTMLElement): string[] =>
	[...host.querySelectorAll('app-filter-form .wg-error')].map((error) => textOf(error));

const focused = (): string | undefined => document.activeElement?.id;

async function click(page: Page, id: string): Promise<void> {
	byId(page.host, id).click();
	await page.fixture.whenStable();
}

async function choose(page: Page, id: string, value: string): Promise<void> {
	const select = byId(page.host, id);
	assert(select instanceof HTMLSelectElement);
	select.value = value;
	select.dispatchEvent(new Event('change'));
	await page.fixture.whenStable();
}

async function type(page: Page, id: string, text: string): Promise<void> {
	const control = field(page.host, id);
	control.value = text;
	control.dispatchEvent(new Event('input'));
	await page.fixture.whenStable();
}

async function openForm(page: Page, chosen: ListField): Promise<void> {
	await click(page, 'task-filter-button');
	await choose(page, 'task-filter-field', chosen.id);
}

const apply = async (page: Page): Promise<void> => click(page, 'task-filter-apply');

async function setFilter(page: Page, { id }: ListField, filter: FieldFilter | null): Promise<void> {
	TestBed.inject(FieldFilters).set(EXAMPLE_PROJECT.id, id, filter);
	await page.fixture.whenStable();
}

async function deliver(page: Page, project: ProjectDetail): Promise<void> {
	page.projects.detail.set(project);
	await page.fixture.whenStable();
}

async function addTask(page: Page): Promise<void> {
	const control = field(page.host, `task-new-${SECTIONS.todo}`);
	control.value = 'Laub rechen';
	control.form?.dispatchEvent(new Event('submit', { cancelable: true }));
	await settled();
}

const entry = ({ id }: ListField): string => `task-filter-entry-${id}`;
const remove = ({ id }: ListField): string => `task-filter-remove-${id}`;

const IN_ROOF: FieldFilter = { kind: 'contains', text: 'Dach' };
const DEAR: FieldFilter = { from: 50_000, kind: 'range', to: null };
const ROOFERS: FieldFilter = { kind: 'trade', trade: 'Dach' };

/**
 * @param id - The task that gets them.
 * @param subtaskValues - Its sub-tasks.
 * @param fields - The fields of the project.
 * @returns The example with these sub-tasks.
 */
function withSubtasks(
	id: string,
	subtaskValues: SubtaskValues[],
	...fields: readonly ListField[]
): ProjectDetail {
	const project = projectWith(...fields);
	const add = (task: ListedTask): ListedTask =>
		task.id === id ? { ...task, subtaskValues } : task;
	return { ...project, tasks: project.tasks.map((task) => add(task)) };
}

const subtask = (
	id: string,
	values: ListValue[],
	completedAt: string | null = null,
): SubtaskValues => ({ completedAt, id, name: `Unteraufgabe ${id}`, values });

const DONE_AT = '2027-01-04T10:00:00.000Z';

describe(FilterFormComponent, () => {
	afterEach(() => {
		document.body.replaceChildren();
	});

	it('is offered only with fields, and leaves only one part open', async () => {
		const page = await render();

		expect(page.host.querySelector('#task-filter-button')).toBeNull();

		await deliver(page, projectWith(FIELDS.text));
		await click(page, 'task-columns-button');
		await click(page, 'task-filter-button');

		expect(page.host.querySelector('#task-columns')).toBeNull();
		expect(byId(page.host, 'task-filter-button').getAttribute('aria-expanded')).toBe('true');

		await click(page, 'task-columns-button');

		expect(page.host.querySelector('#task-filter')).toBeNull();
	});

	it.each([
		{
			by: FIELDS.text,
			changed: { tasks: [HEDGE, CONTRACTOR], text: 'Ort: enthält „Garten“' },
			fill: async (page: Page) => type(page, 'task-filter-text', 'Dach'),
			first: { tasks: [GUTTER], text: 'Ort: enthält „Dach“' },
			refill: async (page: Page) => type(page, 'task-filter-text', 'Garten'),
		},
		{
			by: FIELDS.number,
			changed: { tasks: [HEDGE], text: 'Zählerstand: 9,25 bis 10' },
			fill: async (page: Page) => type(page, 'task-filter-from', '9,25'),
			first: { tasks: [GUTTER, HEDGE], text: 'Zählerstand: ab 9,25' },
			refill: async (page: Page) => type(page, 'task-filter-to', '10'),
		},
		{
			by: FIELDS.amount,
			changed: { tasks: [HEDGE, CONTRACTOR], text: 'Kosten: bis 999,00 €' },
			fill: async (page: Page) => {
				await type(page, 'task-filter-from', '0');
				await type(page, 'task-filter-to', '999');
			},
			first: { tasks: [CONTRACTOR], text: 'Kosten: 0,00 € bis 999,00 €' },
			refill: async (page: Page) => type(page, 'task-filter-from', ''),
		},
		{
			by: FIELDS.date,
			changed: { tasks: [HEDGE, CONTRACTOR], text: 'Termin: bis 01.02.2027' },
			fill: async (page: Page) => type(page, 'task-filter-from', '2027-02-01'),
			first: { tasks: [GUTTER, CONTRACTOR], text: 'Termin: ab 01.02.2027' },
			refill: async (page: Page) => {
				await type(page, 'task-filter-from', '');
				await type(page, 'task-filter-to', '2027-02-01');
			},
		},
		{
			by: FIELDS.choice,
			changed: { tasks: [GUTTER, HEDGE, CONTRACTOR], text: 'Stand: Offen oder Beauftragt' },
			fill: async (page: Page) => click(page, 'task-filter-id-o-ordered'),
			first: { tasks: [GUTTER], text: 'Stand: Beauftragt' },
			refill: async (page: Page) => click(page, 'task-filter-id-o-open'),
		},
		{
			by: FIELDS.person,
			changed: { tasks: [CONTRACTOR], text: 'Ansprechperson: Erika Beispiel' },
			fill: async (page: Page) => {
				await click(page, 'task-filter-id-p-max');
				await click(page, 'task-filter-id-p-erika');
			},
			first: {
				tasks: [GUTTER, CONTRACTOR],
				text: 'Ansprechperson: Erika Beispiel oder Max Muster',
			},
			refill: async (page: Page) => click(page, 'task-filter-id-p-max'),
		},
		{
			by: FIELDS.provider,
			changed: { tasks: [], text: 'Firma: ohne Angabe' },
			fill: async (page: Page) => click(page, 'task-filter-id-c-archived'),
			first: { tasks: [HEDGE], text: 'Firma: Alte Gärtnerei' },
			refill: async (page: Page) => click(page, 'task-filter-empty'),
		},
	])('sets, changes and removes a filter of the type $by.type', async (example) => {
		const { by, changed, fill, first, refill } = example;
		const page = await render({ project: projectWith(...ALL_FIELDS) });
		const all = names(page.host);
		await openForm(page, by);
		await fill(page);

		expect(names(page.host)).toStrictEqual(all);

		await apply(page);

		expect([entries(page.host), names(page.host), focused()]).toStrictEqual([
			[first.text],
			first.tasks,
			entry(by),
		]);

		await click(page, entry(by));

		expect(focused()).toBe('task-filter-field');

		await refill(page);
		await apply(page);

		expect([entries(page.host), names(page.host)]).toStrictEqual([[changed.text], changed.tasks]);

		await click(page, remove(by));

		expect([entries(page.host), names(page.host), focused()]).toStrictEqual([
			[],
			all,
			'task-filter-button',
		]);
	});

	it.each([
		{ by: { id: '' }, error: 'Bitte ein Feld wählen.', next: 'task-filter-field' },
		{ by: FIELDS.text, error: 'Bitte einen Text eingeben.', next: 'task-filter-text' },
		{ by: FIELDS.date, error: 'Bitte „Von“ oder „Bis“ ausfüllen.', next: 'task-filter-from' },
		{
			by: FIELDS.choice,
			error: 'Bitte mindestens einen Eintrag wählen.',
			next: 'task-filter-id-o-open',
		},
	])('refuses an empty form in words: $error', async ({ by, error, next }) => {
		const page = await render({ project: projectWith(...ALL_FIELDS) });
		await click(page, 'task-filter-button');
		await choose(page, 'task-filter-field', by.id);
		await apply(page);

		expect(errors(page.host)).toStrictEqual([error]);
		expect(focused()).toBe(next);
		expect(entries(page.host)).toStrictEqual([]);
	});

	it('reads numbers in the language shown, and keeps what it refuses', async () => {
		const page = await render({ project: projectWith(FIELDS.number) });
		await openForm(page, FIELDS.number);
		await type(page, 'task-filter-from', '12.5');
		await type(page, 'task-filter-to', '1.000');
		await apply(page);

		expect(errors(page.host)).toStrictEqual(['Bitte eine Zahl eingeben, zum Beispiel 1.234,5.']);
		expect(field(page.host, 'task-filter-from').value).toBe('12.5');
		expect(field(page.host, 'task-filter-from').getAttribute('aria-describedby')).toBe(
			'task-filter-from-error',
		);

		await type(page, 'task-filter-from', '12,5');

		expect(errors(page.host)).toStrictEqual([]);

		await apply(page);

		expect(entries(page.host)).toStrictEqual(['Zählerstand: 12,5 bis 1.000']);
	});

	it('reads 12.5 in English', async () => {
		const page = await render({ project: projectWith(FIELDS.number) });
		await TestBed.inject(I18n).use('en');
		await openForm(page, FIELDS.number);
		await type(page, 'task-filter-from', '12.5');
		await apply(page);

		expect(page.host.querySelector('#task-filter')).toBeNull();
		expect(entries(page.host)).toStrictEqual(['Zählerstand: from 12.5']);
	});

	it('refuses a start after the end at the end', async () => {
		const page = await render({ project: projectWith(FIELDS.amount) });
		await openForm(page, FIELDS.amount);
		await type(page, 'task-filter-from', '100');
		await type(page, 'task-filter-to', '99,99');
		await apply(page);

		expect(errors(page.host)).toStrictEqual(['„Von“ darf nicht nach „Bis“ liegen.']);
		expect(focused()).toBe('task-filter-to');

		await type(page, 'task-filter-from', '99,99');

		expect(errors(page.host)).toStrictEqual([]);
	});

	it('keeps what was typed for a field while another one is looked at', async () => {
		const page = await render({ project: projectWith(FIELDS.text, FIELDS.amount) });
		await openForm(page, FIELDS.text);
		await type(page, 'task-filter-text', 'Keller');
		await choose(page, 'task-filter-field', FIELDS.amount.id);
		await choose(page, 'task-filter-field', FIELDS.text.id);

		expect(field(page.host, 'task-filter-text').value).toBe('Keller');
	});

	it('shows no error of another field when the line opens the form for one', async () => {
		const page = await render({ project: projectWith(FIELDS.amount, FIELDS.date) });
		await setFilter(page, FIELDS.date, { from: '2027-01-01', kind: 'range', to: null });
		await openForm(page, FIELDS.amount);
		await type(page, 'task-filter-from', 'viel');
		await apply(page);

		expect(errors(page.host)).toHaveLength(1);

		await click(page, entry(FIELDS.date));

		expect(errors(page.host)).toStrictEqual([]);
		expect(field(page.host, 'task-filter-from').getAttribute('aria-invalid')).toBe('false');
	});

	it('leaves nothing of a half-typed date in the control of another field', async () => {
		const other: ListField = { ...FIELDS.date, id: 'f-date-2', name: 'Abnahme' };
		const page = await render({ project: projectWith(FIELDS.date, other) });
		await openForm(page, FIELDS.date);
		// Only the control knows what is half typed: no event tells the form.
		field(page.host, 'task-filter-from').value = '2027-02-01';
		await choose(page, 'task-filter-field', other.id);

		expect(field(page.host, 'task-filter-from').value).toBe('');
	});

	it('keeps the mark of the other limit while one is corrected', async () => {
		const page = await render({ project: projectWith(FIELDS.number) });
		await openForm(page, FIELDS.number);
		await type(page, 'task-filter-from', 'viel');
		await type(page, 'task-filter-to', 'mehr');
		await apply(page);
		await type(page, 'task-filter-to', '5');

		expect(field(page.host, 'task-filter-from').getAttribute('aria-invalid')).toBe('true');
		expect(field(page.host, 'task-filter-to').getAttribute('aria-invalid')).toBe('false');
	});

	it('keeps what was typed through a load of the project', async () => {
		const page = await render({ project: projectWith(FIELDS.text) });
		await openForm(page, FIELDS.text);
		await type(page, 'task-filter-text', 'Keller');
		field(page.host, 'task-filter-text').focus();
		await deliver(page, projectWith(FIELDS.text, FIELDS.date));

		expect(field(page.host, 'task-filter-text').value).toBe('Keller');
		expect(focused()).toBe('task-filter-text');

		await apply(page);

		expect(entries(page.host)).toStrictEqual(['Ort: enthält „Keller“']);
	});

	it('moves the focus to the entry although Safari gave it to the page around the button', async () => {
		const page = await render({ project: projectWith(FIELDS.text) });
		const main = document.createElement('main');
		main.tabIndex = -1;
		document.body.append(main);
		main.append(page.host);
		await openForm(page, FIELDS.text);
		await type(page, 'task-filter-text', 'Dach');
		main.focus();
		await apply(page);

		expect(focused()).toBe(entry(FIELDS.text));
	});

	it('closes with Escape without setting anything', async () => {
		const page = await render({ project: projectWith(FIELDS.text) });
		await openForm(page, FIELDS.text);
		await type(page, 'task-filter-text', 'Keller');
		field(page.host, 'task-filter-text').dispatchEvent(
			new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }),
		);
		await page.fixture.whenStable();

		expect(page.host.querySelector('#task-filter')).toBeNull();
		expect(focused()).toBe('task-filter-button');
		expect(entries(page.host)).toStrictEqual([]);
	});

	it('still shows a person as chosen whom no task has any more', async () => {
		const page = await render({ project: projectWith(FIELDS.person) });
		await setFilter(page, FIELDS.person, { ids: ['p-gone', 'p-max'], kind: 'oneOf' });

		expect(entries(page.host)).toStrictEqual([
			'Ansprechperson: Max Muster oder eine Person, die hier nicht mehr vorkommt',
		]);

		await click(page, entry(FIELDS.person));

		expect(field(page.host, 'task-filter-id-p-gone').checked).toBe(true);

		await click(page, 'task-filter-id-p-gone');

		expect(field(page.host, 'task-filter-id-p-gone').checked).toBe(false);

		await apply(page);

		expect(entries(page.host)).toStrictEqual(['Ansprechperson: Max Muster']);
	});

	it('goes on to its button when its field is deleted meanwhile', async () => {
		const page = await render({ project: projectWith(FIELDS.text, FIELDS.amount) });
		await openForm(page, FIELDS.amount);
		field(page.host, 'task-filter-to').focus();
		await deliver(page, projectWith(FIELDS.text));

		expect(focused()).toBe('task-filter-button');
		expect(textOf(byId(page.host, 'task-filter'))).not.toContain('Kosten');
	});
});

describe(ActiveFiltersComponent, () => {
	afterEach(() => {
		document.body.replaceChildren();
	});

	it('says what hides tasks and how many are left, and clears all at once', async () => {
		const page = await render({ project: projectWith(...ALL_FIELDS) });

		expect(said(page.host)).toBe('');

		await setFilter(page, FIELDS.amount, DEAR);

		expect(said(page.host)).toBe('2 Aufgaben werden angezeigt.');

		await setFilter(page, FIELDS.text, IN_ROOF);

		expect([entries(page.host), names(page.host)]).toStrictEqual([
			['Kosten: ab 500,00 €', 'Ort: enthält „Dach“'],
			[GUTTER],
		]);
		expect(said(page.host)).toBe('1 Aufgabe wird angezeigt.');

		await click(page, 'task-filter-clear');

		expect([names(page.host).length, said(page.host), focused()]).toStrictEqual([
			3,
			'',
			'task-filter-button',
		]);
	});

	it('moves the focus to the next entry, and after the last one to the button', async () => {
		const page = await render({ project: projectWith(...ALL_FIELDS) });
		await setFilter(page, FIELDS.amount, DEAR);
		await setFilter(page, FIELDS.text, IN_ROOF);
		await setFilter(page, FIELDS.date, { kind: 'empty' });
		await click(page, remove(FIELDS.amount));

		expect(focused()).toBe(entry(FIELDS.text));

		await click(page, remove(FIELDS.date));

		expect(focused()).toBe('task-filter-button');
	});

	it.each([
		{ left: [FIELDS.text, FIELDS.date], next: entry(FIELDS.date) },
		{ left: [FIELDS.text], next: 'task-filter-button' },
		{ left: [], next: 'task-sort' },
	])('moves the focus to #$next when a load takes the entry away', async ({ left, next }) => {
		const page = await render({ project: projectWith(FIELDS.text, FIELDS.amount, FIELDS.date) });
		await setFilter(page, FIELDS.amount, DEAR);
		await setFilter(page, FIELDS.date, { from: '2027-01-01', kind: 'range', to: null });
		byId(page.host, entry(FIELDS.amount)).focus();
		await deliver(page, projectWith(...left));

		expect(entries(page.host).join(',')).not.toContain('Kosten');
		expect(focused()).toBe(next);
	});

	it('shows the tasks again when the field of the filter is deleted', async () => {
		const page = await render({ project: projectWith(FIELDS.text, FIELDS.amount) });
		await setFilter(page, FIELDS.amount, DEAR);
		await deliver(page, projectWith(FIELDS.text));

		expect(entries(page.host)).toStrictEqual([]);
		expect(names(page.host)).toStrictEqual([GUTTER, HEDGE, CONTRACTOR]);
	});

	it('stays through a load, the other view and another project', async () => {
		const page = await render({ project: projectWith(FIELDS.text) });
		await setFilter(page, FIELDS.text, IN_ROOF);
		await deliver(page, projectWith(FIELDS.text, FIELDS.date));

		expect(names(page.host)).toStrictEqual([GUTTER]);

		await change(page, { view: 'board' });

		expect(names(page.host)).toStrictEqual([GUTTER]);

		page.fixture.componentRef.setInput('projectId', OTHER_PROJECT);
		await deliver(page, { ...projectWith(FIELDS.text), id: OTHER_PROJECT });

		expect([entries(page.host), names(page.host).length]).toStrictEqual([[], 3]);

		page.fixture.componentRef.setInput('projectId', EXAMPLE_PROJECT.id);
		await deliver(page, projectWith(FIELDS.text));

		expect([entries(page.host), names(page.host)]).toStrictEqual([
			['Ort: enthält „Dach“'],
			[GUTTER],
		]);
	});

	it('counts with "only mine"', async () => {
		const page = await render({ project: projectWith(FIELDS.amount) });
		await setFilter(page, FIELDS.amount, DEAR);

		expect(names(page.host)).toStrictEqual([GUTTER, CONTRACTOR]);

		await change(page, { onlyMine: true });

		expect([names(page.host), said(page.host)]).toStrictEqual([
			[GUTTER],
			'1 Aufgabe wird angezeigt.',
		]);
	});

	it('counts with "open, done, all"', async () => {
		const page = await render({ project: projectWith(FIELDS.text) });
		await setFilter(page, FIELDS.text, { kind: 'empty' });

		expect(said(page.host)).toBe('0 Aufgaben werden angezeigt.');
		expect(textOf(page.host)).toContain('Keine Aufgabe passt zum Filter.');

		await change(page, { show: 'all' });

		expect([names(page.host), said(page.host)]).toStrictEqual([
			['Rasen mähen'],
			'1 Aufgabe wird angezeigt.',
		]);
	});
});

describe.each(['list', 'board'] as const)('a filter in the %s', (view) => {
	afterEach(() => {
		document.body.replaceChildren();
	});

	it('names the sub-tasks that match, the done ones too', async () => {
		const project = withSubtasks(
			TASKS.hedge,
			[
				subtask('open', [valueOf.text('Dachboden')]),
				subtask('other', [valueOf.text('Keller')]),
				subtask('done', [valueOf.text('Dach')], DONE_AT),
			],
			FIELDS.text,
		);
		const page = await render({ project, view });
		await setFilter(page, FIELDS.text, IN_ROOF);
		const links = [...row(page.host, TASKS.hedge).querySelectorAll('[id^="task-found-"]')].filter(
			(element) => element instanceof HTMLAnchorElement,
		);

		expect(names(page.host)).toStrictEqual([GUTTER, HEDGE]);
		expect(links.map(({ id, pathname }) => [id, pathname])).toStrictEqual([
			['task-found-open', '/aufgaben/open'],
			['task-found-done', '/aufgaben/done'],
		]);
		expect(links.map((link) => textOf(link.closest('li')))).toStrictEqual([
			'Unteraufgabe open',
			'Unteraufgabe done(erledigt)',
		]);
		expect(row(page.host, TASKS.gutter).querySelector('.task-found')).toBeNull();
	});

	it('names three sub-tasks and counts the others', async () => {
		const subtasks = ['1', '2', '3', '4', '5'].map((id) => subtask(id, [valueOf.text('Dach')]));
		const page = await render({
			project: withSubtasks(TASKS.hedge, subtasks, FIELDS.text),
			view,
		});
		await setFilter(page, FIELDS.text, IN_ROOF);

		expect(
			[...row(page.host, TASKS.hedge).querySelectorAll('.task-found li')].map((item) =>
				textOf(item),
			),
		).toStrictEqual(['Unteraufgabe 1', 'Unteraufgabe 2', 'Unteraufgabe 3', 'und 2 weitere']);
	});

	it('moves the focus to the task when the sub-task no longer matches', async () => {
		const both = [
			subtask('first', [valueOf.text('Dach')]),
			subtask('second', [valueOf.text('Dach')]),
		];
		const page = await render({ project: withSubtasks(TASKS.hedge, both, FIELDS.text), view });
		await setFilter(page, FIELDS.text, IN_ROOF);
		byId(page.host, 'task-found-first').focus();
		await deliver(page, withSubtasks(TASKS.hedge, both.slice(1), FIELDS.text));

		expect(focused()).toBe(`task-link-${TASKS.hedge}`);
	});

	it('counts the hidden tasks when a task is moved', async () => {
		const project = projectWith(FIELDS.choice);
		const tasks = project.tasks.map((task) => ({
			...task,
			completedAt: null,
			sectionId: SECTIONS.todo,
		}));
		const page = await render({ project: { ...project, tasks }, view });
		// The contractor comes after the gutter, which is hidden, and the hedge.
		await setFilter(page, FIELDS.choice, { ids: ['o-open'], kind: 'oneOf' });

		expect(names(page.host)).toStrictEqual([HEDGE, CONTRACTOR]);

		press(await openMove(page, TASKS.contractor), 'Nach oben');
		await settled();
		await deliver(page, { ...project, tasks });
		await dragTask(page, TASKS.hedge, { clientY: 199, target: `task-row-${TASKS.contractor}` });

		expect(moves(page)).toStrictEqual([
			[TASKS.contractor, { index: 1 }],
			[TASKS.hedge, { index: 3 }],
		]);
	});
});

describe('a new task', () => {
	afterEach(() => {
		document.body.replaceChildren();
	});

	it.each([
		{ filter: IN_ROOF, name: 'hides', text: HIDDEN },
		{ filter: { kind: 'empty' }, name: 'does not hide', text: '„Laub rechen“ ist angelegt.' },
	] as const)('says that a filter $name a new task', async ({ filter, text }) => {
		const page = await render({ project: projectWith(FIELDS.text) });
		await setFilter(page, FIELDS.text, filter);
		await addTask(page);
		await page.fixture.whenStable();

		expect(textOf(page.host.querySelector('.task-notice'))).toContain(text);
	});
});

/** Shows a change while a request is open: the page is not stable before its answer. */
const pass = async (): Promise<void> => {
	TestBed.tick();
	await settled();
	TestBed.tick();
};

const clickAsking = async (page: Page, id: string): Promise<void> => {
	byId(page.host, id).click();
	await pass();
};

const filterByTrade = async (): Promise<void> => {
	TestBed.inject(FieldFilters).set(EXAMPLE_PROJECT.id, FIELDS.provider.id, ROOFERS);
	await pass();
};

const [ROOFER] = EXAMPLE_PROVIDERS;

const withCompany = (task: ListedTask, id: string): ListedTask => ({
	...task,
	values: [valueOf.provider(id, 'Beispiel')],
});

/**
 * @returns The example with the gutter at a roofer of the list, and the others at a company that is
 *   no roofer.
 */
function roofProject(): ProjectDetail {
	const [gutter, ...others] = EXAMPLE_PROJECT.tasks;
	return {
		...EXAMPLE_PROJECT,
		fields: [FIELDS.text, FIELDS.provider],
		tasks: [withCompany(gutter, ROOFER.id), ...others.map((task) => withCompany(task, 'c-other'))],
	};
}

const NEW_COMPANY = {
	...ROOFER,
	company: 'Muster Bedachung',
	id: 'aaaaaaaa-0000-4000-8000-000000000099',
};

/**
 * @returns A new answer of the same project: a colleague gave the hedge to a company that was just
 *   added.
 */
function withNewCompany(): ProjectDetail {
	const project = roofProject();
	return {
		...project,
		tasks: project.tasks.map((task) =>
			task.id === TASKS.hedge ? withCompany(task, NEW_COMPANY.id) : task,
		),
	};
}

/** As `deliver`, while a request is open.
 *
 * @param page - The page.
 * @param project - What the load answers.
 */
const arriveAsking = async (page: Page, project: ProjectDetail): Promise<void> => {
	page.projects.detail.set(project);
	await pass();
};

describe('the filter by trade', () => {
	let http: HttpTestingController;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()],
		});
	});

	afterEach(() => {
		document.body.replaceChildren();
		http.verify();
	});

	const start = async (me = BOARD_ME): Promise<Page> => {
		const page = await render({ me, project: roofProject() });
		http = TestBed.inject(HttpTestingController);
		return page;
	};

	const answer = async (page: Page, trades: readonly string[] = ROOFER.trades): Promise<void> => {
		const providers = [{ ...ROOFER, trades: [...trades] }];
		http.expectOne(API_PATHS.providers).flush({ providers });
		await page.fixture.whenStable();
	};

	const fail = async (page: Page): Promise<void> => {
		http
			.expectOne(API_PATHS.providers)
			.error(new ProgressEvent('error'), { status: 0, statusText: 'Offline' });
		await page.fixture.whenStable();
	};

	it('is not offered without the permission, and nothing is asked', async () => {
		const page = await start(ADMIN_ME);
		await setFilter(page, FIELDS.provider, ROOFERS);
		await openForm(page, FIELDS.provider);

		expect(page.host.querySelector('#task-filter-by-trade')).toBeNull();
		expect(page.host.querySelector('#task-filter-id-c-other')).not.toBeNull();
		expect([entries(page.host), names(page.host).length]).toStrictEqual([[], 3]);

		http.expectNone(API_PATHS.providers);
	});

	it('asks for the trades once they are wanted, and not before', async () => {
		const page = await start();
		await openForm(page, FIELDS.text);
		await choose(page, 'task-filter-field', FIELDS.provider.id);
		http.expectNone(API_PATHS.providers);
		await clickAsking(page, 'task-filter-by-trade');

		expect(textOf(byId(page.host, 'task-filter'))).toContain('Die Gewerke werden geladen.');

		await answer(page);
		await choose(page, 'task-filter-trade', 'Dach');
		await apply(page);

		expect([entries(page.host), names(page.host)]).toStrictEqual([
			['Firma: Gewerk Dach'],
			[GUTTER],
		]);
	});

	it('refuses a missing trade in words', async () => {
		const page = await start();
		await openForm(page, FIELDS.provider);
		await clickAsking(page, 'task-filter-by-trade');
		await answer(page);
		await apply(page);

		expect(errors(page.host)).toStrictEqual(['Bitte ein Gewerk wählen.']);
		expect(focused()).toBe('task-filter-trade');
	});

	it('hides nothing and says so until the trades are there', async () => {
		const page = await start();
		await filterByTrade();

		expect(said(page.host)).toBe(
			'3 Aufgaben werden angezeigt. Die Gewerke werden geladen. Bis sie da sind, blendet der Filter nach Gewerk nichts aus.',
		);

		await fail(page);

		expect(names(page.host)).toHaveLength(3);
		expect(textOf(page.host.querySelector(`${LINE} [role="alert"]`))).toBe(
			'Die Gewerke konnten nicht geladen werden. Bis sie da sind, blendet der Filter nach Gewerk nichts aus.',
		);

		await clickAsking(page, 'task-filter-reload');
		await answer(page);

		expect([names(page.host), focused()]).toStrictEqual([[GUTTER], entry(FIELDS.provider)]);
		expect(page.host.querySelector(`${LINE} [role="alert"]`)).toBeNull();
	});

	it('says that it hides a new task while the trades are loading', async () => {
		const page = await start();
		await filterByTrade();
		await addTask(page);
		await pass();

		expect(textOf(page.host.querySelector('.task-notice'))).toContain(HIDDEN);

		await answer(page);
	});

	it('says that it hides a new task when the trades are there', async () => {
		const page = await start();
		await filterByTrade();
		await answer(page);
		await addTask(page);
		await pass();

		expect(textOf(page.host.querySelector('.task-notice'))).toContain(HIDDEN);
	});

	it('says that a new task is hidden although the trades could not be loaded, as they load again', async () => {
		const page = await start();
		await filterByTrade();
		await fail(page);
		await addTask(page);
		await pass();

		expect(textOf(page.host.querySelector('.task-notice'))).toBe(
			'„Laub rechen“ ist angelegt, aber durch den Filter ausgeblendet.',
		);
	});

	const answerBoth = async (page: Page): Promise<void> => {
		http.expectOne(API_PATHS.providers).flush({ providers: [ROOFER, NEW_COMPANY] });
		await page.fixture.whenStable();
	};

	it('finds the task of a company that a load of the project brings', async () => {
		const page = await start();
		await filterByTrade();
		await answer(page);
		await arriveAsking(page, withNewCompany());

		// The trades known so far stay in use meanwhile.
		expect([names(page.host), said(page.host)]).toStrictEqual([
			[GUTTER],
			'1 Aufgabe wird angezeigt.',
		]);

		await answerBoth(page);

		expect(names(page.host)).toStrictEqual([GUTTER, HEDGE]);
	});

	it('hides nothing and says so when the trades cannot be loaded again', async () => {
		const page = await start();
		await filterByTrade();
		await answer(page);
		await arriveAsking(page, withNewCompany());
		await fail(page);

		expect(names(page.host)).toHaveLength(3);
		expect(textOf(page.host.querySelector(`${LINE} [role="alert"]`))).toContain(
			'Die Gewerke konnten nicht geladen werden.',
		);
	});

	it('asks once more when the project arrives while the trades are loading', async () => {
		const page = await start();
		await filterByTrade();
		await arriveAsking(page, withNewCompany());
		// This answer may be older than the company.
		http.expectOne(API_PATHS.providers).flush({ providers: [ROOFER] });
		await pass();

		expect(names(page.host)).toStrictEqual([GUTTER]);

		await answerBoth(page);

		expect(names(page.host)).toStrictEqual([GUTTER, HEDGE]);
	});

	it('loads the trades of an earlier visit again when the page opens', async () => {
		const page = await start();
		await filterByTrade();
		await answer(page);
		const again = reopen(page, withNewCompany());
		await pass();

		expect(names(again.host)).toStrictEqual([GUTTER]);

		await answerBoth(again);

		expect(names(again.host)).toStrictEqual([GUTTER, HEDGE]);
	});

	it('loads the trades again for a filter that is set after a load of the project', async () => {
		const page = await start();
		await openForm(page, FIELDS.provider);
		await clickAsking(page, 'task-filter-by-trade');
		await answer(page);
		await arriveAsking(page, withNewCompany());
		http.expectNone(API_PATHS.providers);
		await choose(page, 'task-filter-trade', 'Dach');
		await clickAsking(page, 'task-filter-apply');
		await answerBoth(page);

		expect(names(page.host)).toStrictEqual([GUTTER, HEDGE]);
	});

	it('asks nothing for a load of the project once the filter is removed', async () => {
		const page = await start();
		await filterByTrade();
		await answer(page);
		await click(page, remove(FIELDS.provider));
		await arriveAsking(page, withNewCompany());

		expect(names(page.host)).toHaveLength(3);

		http.expectNone(API_PATHS.providers);
	});

	it('loads again in the form, and the focus stays there', async () => {
		const page = await start();
		await openForm(page, FIELDS.provider);
		await clickAsking(page, 'task-filter-by-trade');
		await fail(page);
		byId(page.host, 'task-filter-retry').focus();
		await clickAsking(page, 'task-filter-retry');

		expect(focused()).toBe('task-filter-trade');

		await answer(page);

		expect(textOf(byId(page.host, 'task-filter-trade'))).toContain('Dach');
	});

	it('follows the trades of a company that change elsewhere', async () => {
		const page = await start();
		await filterByTrade();
		await answer(page);

		expect(names(page.host)).toStrictEqual([GUTTER]);

		TestBed.inject(ProvidersApi).reload();
		await pass();
		await answer(page, ['Sanitär']);

		expect([entries(page.host), names(page.host)]).toStrictEqual([['Firma: Gewerk Dach'], []]);
	});

	it('ends with the permission', async () => {
		const page = await start();
		await filterByTrade();
		await answer(page);
		await openForm(page, FIELDS.provider);
		byId(page.host, 'task-filter-by-trade').focus();
		const session: unknown = TestBed.inject(SessionStore);
		assert(session instanceof FakeSession);
		session.set({ ...BOARD_ME, permissions: [] });
		await page.fixture.whenStable();

		expect([entries(page.host), names(page.host).length]).toStrictEqual([[], 3]);
		expect(focused()).toBe('task-filter-button');
	});
});
