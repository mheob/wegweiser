/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { TestBed } from '@angular/core/testing';
import type { ListedTask, ListField, ProjectDetail } from '@wegweiser/shared';
import { afterEach, assert, describe, expect, it } from 'vite-plus/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { I18n } from '#/i18n/i18n';
import { ColumnChooserComponent } from '#/projects/column-chooser';
import { EXAMPLE_PROJECT, SECTIONS, TASKS } from '#/projects/testing/example-project';
import { ALL_FIELDS, allColumnsChosen, projectWith } from '#/projects/testing/fields-project';
import {
	byId,
	change,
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
import { ProjectViewSettings } from '#/tasks/project-view-settings';
import { FIELDS } from '#/tasks/testing/example-fields';
import { memoryStorage } from '#/tasks/testing/memory-storage';
import { ViewSettings } from '#/tasks/view-settings';

const STANDARD = ['Aufgabe', 'Fällig', 'Priorität', 'Verantwortlich'];

/**
 * @param host - The page.
 * @returns The header cells of the first section.
 */
const headerCells = (host: HTMLElement): HTMLElement[] => [
	...host.querySelectorAll<HTMLElement>('section:first-of-type thead th'),
];

const headers = (host: HTMLElement): string[] => headerCells(host).map((cell) => textOf(cell));

/**
 * @param host - The page.
 * @returns The names of the tasks of the first section, in the list or on the board.
 */
const names = (host: HTMLElement): string[] =>
	[...host.querySelectorAll('section:first-of-type [id^="task-link-"]')].map((link) =>
		textOf(link),
	);

const cells = (host: HTMLElement, id: string): string[] =>
	[...row(host, id).querySelectorAll('.task-field')].map((cell) => textOf(cell));

const sortSelect = (host: HTMLElement): HTMLSelectElement => {
	const select = byId(host, 'task-sort');
	assert(select instanceof HTMLSelectElement);
	return select;
};

async function sortBy(page: Page, value: string): Promise<void> {
	const select = sortSelect(page.host);
	select.value = value;
	select.dispatchEvent(new Event('change'));
	await page.fixture.whenStable();
}

async function click(page: Page, id: string): Promise<void> {
	byId(page.host, id).click();
	await page.fixture.whenStable();
}

/**
 * @param page - The rendered page.
 * @param project - What a reload answers.
 */
async function deliver(page: Page, project: ProjectDetail): Promise<void> {
	page.projects.detail.set(project);
	await page.fixture.whenStable();
}

const inFirstSection = (task: ListedTask): ListedTask => ({
	...task,
	completedAt: null,
	sectionId: SECTIONS.todo,
});

/**
 * @param fields - The fields the project has.
 * @returns The example with all tasks open and in the first section, so one order shows them all.
 */
const together = (...fields: readonly ListField[]): ProjectDetail => {
	const project = projectWith(...fields);
	return { ...project, tasks: project.tasks.map((task) => inFirstSection(task)) };
};

const GUTTER = 'Dachrinne reinigen';
const HEDGE = 'Hecke schneiden';
const CONTRACTOR = 'Angebot Gärtner einholen';
const LAWN = 'Rasen mähen';

describe(ColumnChooserComponent, () => {
	afterEach(() => {
		document.body.replaceChildren();
	});

	it('has no button, group or column without fields', async () => {
		const { host } = await render();

		expect(headers(host)).toStrictEqual([...STANDARD, 'Aktionen']);
		expect(host.querySelector('#task-columns-button')).toBeNull();
		expect(host.querySelector('#task-sort optgroup')).toBeNull();
		expect(host.querySelector('.wg-table-wrap')?.hasAttribute('tabindex')).toBe(false);
	});

	it('shows the first two fields between the people and the actions', async () => {
		const { host } = await render({ project: projectWith(...ALL_FIELDS) });

		expect(headers(host)).toStrictEqual([...STANDARD, 'Ort', 'Kosten', 'Aktionen']);
		expect(cells(host, TASKS.gutter)).toStrictEqual(['Dach', '1.234,56 €']);
		expect(
			[...row(host, TASKS.gutter).querySelectorAll<HTMLElement>('.task-field')].map((cell) => [
				cell.dataset['label'],
				cell.classList.contains('num'),
			]),
		).toStrictEqual([
			['Ort', false],
			['Kosten', true],
		]);
	});

	it('shows the chosen fields in the order of the project, and keeps them for the next visit', async () => {
		const storage = memoryStorage();
		const project = projectWith(...ALL_FIELDS);
		const page = await render({ project, storage });
		await click(page, 'task-columns-button');

		expect(
			ALL_FIELDS.filter(({ id }) => field(page.host, `task-column-${id}`).checked),
		).toStrictEqual([FIELDS.text, FIELDS.amount]);

		await click(page, `task-column-${FIELDS.provider.id}`);
		await click(page, `task-column-${FIELDS.number.id}`);
		await click(page, `task-column-${FIELDS.text.id}`);

		const chosen = [...STANDARD, 'Kosten', 'Zählerstand', 'Firma', 'Aktionen'];

		expect(headers(page.host)).toStrictEqual(chosen);

		TestBed.resetTestingModule();
		document.body.replaceChildren();
		const again = await render({ project, storage });

		expect(headers(again.host)).toStrictEqual(chosen);
	});

	it('takes no column as a choice, also on the next visit', async () => {
		const storage = memoryStorage();
		const project = projectWith(FIELDS.text);
		const page = await render({ project, storage });
		await click(page, 'task-columns-button');
		await click(page, `task-column-${FIELDS.text.id}`);

		expect(headers(page.host)).toStrictEqual([...STANDARD, 'Aktionen']);

		TestBed.resetTestingModule();
		document.body.replaceChildren();
		const again = await render({ project, storage });

		expect(headers(again.host)).toStrictEqual([...STANDARD, 'Aktionen']);
	});

	it('drops a column and a sort whose field is deleted', async () => {
		const page = await render({ project: together(FIELDS.text, FIELDS.amount) });
		await sortBy(page, 'name');
		await sortBy(page, FIELDS.amount.id);

		expect(names(page.host)).toStrictEqual([HEDGE, CONTRACTOR, GUTTER, LAWN]);

		await deliver(page, together(FIELDS.text));

		expect(headers(page.host)).toStrictEqual([...STANDARD, 'Ort', 'Aktionen']);
		expect(names(page.host)).toStrictEqual([CONTRACTOR, GUTTER, HEDGE, LAWN]);
		expect(sortSelect(page.host).value).toBe('name');
	});

	it('names an amount only where the project delivers it, also when it was chosen before', async () => {
		const storage = memoryStorage();
		const before = {
			columns: [FIELDS.amount.id, FIELDS.text.id],
			sort: { descending: true, field: FIELDS.amount.id },
		};
		storage.setItem(`wg.projectView.${BOARD_ME.id}.${EXAMPLE_PROJECT.id}`, JSON.stringify(before));
		const page = await render({ project: projectWith(FIELDS.text, FIELDS.date), storage });
		await click(page, 'task-columns-button');

		expect(headers(page.host)).toStrictEqual([...STANDARD, 'Ort', 'Aktionen']);
		expect(sortSelect(page.host).value).toBe('manual');
		expect(textOf(page.host)).not.toContain('Kosten');
	});

	it('keeps a chosen column that is missing for a while when another one is chosen', async () => {
		const project = projectWith(FIELDS.text, FIELDS.amount, FIELDS.date);
		const page = await render({ project, storage: allColumnsChosen(project) });
		await deliver(page, projectWith(FIELDS.text, FIELDS.date));
		await click(page, 'task-columns-button');
		await click(page, `task-column-${FIELDS.date.id}`);
		await click(page, `task-column-${FIELDS.text.id}`);
		await click(page, `task-column-${FIELDS.text.id}`);
		await deliver(page, project);

		expect(headers(page.host)).toStrictEqual([...STANDARD, 'Ort', 'Kosten', 'Aktionen']);
	});

	it('says when there is no value, and marks who and what can no longer be chosen', async () => {
		const project = projectWith(FIELDS.person, FIELDS.provider);
		const [gutter, hedge, ...others] = project.tasks;
		const gone = {
			field: FIELDS.person.id,
			type: 'person' as const,
			value: { active: false, id: 'p-gone', name: 'Max Muster' },
		};
		const { host } = await render({
			project: {
				...project,
				tasks: [
					{ ...gutter, values: [] },
					{ ...hedge, values: [gone, ...hedge.values.filter(({ type }) => type === 'provider')] },
					...others,
				],
			},
		});

		expect(cells(host, TASKS.gutter)).toStrictEqual(['Keine Angabe', 'Keine Angabe']);
		expect(row(host, TASKS.gutter).querySelectorAll('.task-field .wg-small')).toHaveLength(2);
		expect(cells(host, TASKS.hedge)).toStrictEqual([
			'Max Muster Nicht mehr wählbar',
			'Alte Gärtnerei Archiviert',
		]);
		expect(row(host, TASKS.hedge).querySelectorAll('.task-field .wg-chip--warning')).toHaveLength(
			2,
		);
	});

	it('leaves nothing invisible in a copied amount', async () => {
		const page = await render({ project: projectWith(FIELDS.amount) });
		await TestBed.inject(I18n).use('en');
		await page.fixture.whenStable();
		const cell = row(page.host, TASKS.gutter).querySelector('.task-field');

		expect(cell?.textContent.trim()).toBe('€1,234.56');
		expect(cell?.querySelector('wbr')).not.toBeNull();
	});

	it('opens the choice below the controls, and closes it with its button', async () => {
		const page = await render({ project: projectWith(FIELDS.text) });
		const button = byId(page.host, 'task-columns-button');

		expect(button.getAttribute('aria-expanded')).toBe('false');

		await click(page, 'task-columns-button');

		expect(button.getAttribute('aria-expanded')).toBe('true');
		expect(button.getAttribute('aria-controls')).toBe('task-columns');
		expect(page.host.querySelector('#task-columns')).not.toBeNull();

		await click(page, 'task-columns-button');

		expect(page.host.querySelector('#task-columns')).toBeNull();
	});

	it.each(['task-columns-button', `task-column-${FIELDS.text.id}`])(
		'closes the choice with Escape on %s and returns the focus to its button',
		async (focused) => {
			const page = await render({ project: projectWith(FIELDS.text) });
			await click(page, 'task-columns-button');
			byId(page.host, focused).focus();
			document.activeElement?.dispatchEvent(
				new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }),
			);
			await page.fixture.whenStable();

			expect(page.host.querySelector('#task-columns')).toBeNull();
			expect(document.activeElement).toBe(byId(page.host, 'task-columns-button'));
		},
	);

	it('leaves Escape in the sort alone', async () => {
		const page = await render({ project: projectWith(FIELDS.text) });
		await click(page, 'task-columns-button');
		sortSelect(page.host).focus();
		document.activeElement?.dispatchEvent(
			new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }),
		);
		await page.fixture.whenStable();

		expect(page.host.querySelector('app-column-chooser')).not.toBeNull();
		expect(document.activeElement).toBe(sortSelect(page.host));
	});
});

describe.each(['list', 'board'] as const)('the sort by a field in the %s', (view) => {
	afterEach(() => {
		document.body.replaceChildren();
	});

	it.each([
		{ by: FIELDS.text, down: [HEDGE, CONTRACTOR, GUTTER], up: [GUTTER, CONTRACTOR, HEDGE] },
		{ by: FIELDS.amount, down: [GUTTER, CONTRACTOR, HEDGE], up: [HEDGE, CONTRACTOR, GUTTER] },
		{ by: FIELDS.number, down: [GUTTER, HEDGE, CONTRACTOR], up: [CONTRACTOR, HEDGE, GUTTER] },
		{ by: FIELDS.date, down: [GUTTER, CONTRACTOR, HEDGE], up: [HEDGE, CONTRACTOR, GUTTER] },
		{ by: FIELDS.person, down: [GUTTER, CONTRACTOR, HEDGE], up: [HEDGE, CONTRACTOR, GUTTER] },
		{ by: FIELDS.provider, down: [GUTTER, CONTRACTOR, HEDGE], up: [HEDGE, CONTRACTOR, GUTTER] },
	])('sorts by $by.type in both directions, without a value last', async ({ by, down, up }) => {
		const page = await render({ project: together(...ALL_FIELDS), view });
		await sortBy(page, by.id);

		expect(names(page.host)).toStrictEqual([...up, LAWN]);
		expect(textOf(byId(page.host, 'task-sort-direction'))).toBe('Sortierrichtung: Aufsteigend');

		await click(page, 'task-sort-direction');

		expect(names(page.host)).toStrictEqual([...down, LAWN]);
		expect(textOf(byId(page.host, 'task-sort-direction'))).toBe('Sortierrichtung: Absteigend');
	});

	it('sorts options in their own order', async () => {
		const page = await render({ project: together(FIELDS.choice), view });
		await sortBy(page, FIELDS.choice.id);

		expect(names(page.host)).toStrictEqual([HEDGE, CONTRACTOR, GUTTER, LAWN]);

		await click(page, 'task-sort-direction');

		expect(names(page.host)).toStrictEqual([GUTTER, HEDGE, CONTRACTOR, LAWN]);
	});

	it('offers no up and down, but still other sections', async () => {
		const page = await render({ project: projectWith(FIELDS.text), view });
		await sortBy(page, FIELDS.text.id);
		const menu = await openMove(page, TASKS.hedge);

		expect(menuButtons(menu)).toStrictEqual([
			'In den Abschnitt In Arbeit',
			'In den Abschnitt Erledigt',
		]);

		press(menu, 'In den Abschnitt In Arbeit');
		await page.fixture.whenStable();

		expect(moves(page)).toStrictEqual([[TASKS.hedge, { index: 2, sectionId: SECTIONS.progress }]]);
	});

	it('takes a drop as a change of the section only', async () => {
		const page = await render({ project: projectWith(FIELDS.text), view });
		await sortBy(page, FIELDS.text.id);
		await dragTask(page, TASKS.hedge, { clientY: 1, target: `task-row-${TASKS.gutter}` });

		expect(moves(page)).toStrictEqual([]);

		await dragTask(page, TASKS.hedge, { clientY: 201, target: `task-row-${TASKS.contractor}` });

		expect(moves(page)).toStrictEqual([[TASKS.hedge, { index: 2, sectionId: SECTIONS.progress }]]);
	});
});

describe('the sort of a project', () => {
	afterEach(() => {
		document.body.replaceChildren();
	});

	it('offers the fields in a group after the standard sorts', async () => {
		const { host } = await render({ project: projectWith(FIELDS.text, FIELDS.amount) });

		expect(sortSelect(host).querySelector('optgroup')?.label).toBe('Eigene Felder');
		expect(
			[...sortSelect(host).querySelectorAll('optgroup option')].map((option) => textOf(option)),
		).toStrictEqual(['Ort', 'Kosten']);
		expect(sortSelect(host).options).toHaveLength(6);
	});

	it('ends with a standard sort, and leaves the one of another project', async () => {
		const page = await render({ project: projectWith(FIELDS.text) });
		const settings = TestBed.inject(ProjectViewSettings);
		const other = { descending: true, field: FIELDS.date.id };
		settings.change('another-project', { sort: other });
		await sortBy(page, FIELDS.text.id);

		expect(settings.of(EXAMPLE_PROJECT.id).sort).toStrictEqual({
			descending: false,
			field: FIELDS.text.id,
		});

		await sortBy(page, 'name');

		expect(settings.of(EXAMPLE_PROJECT.id).sort).toBeNull();
		expect(settings.of('another-project').sort).toStrictEqual(other);
		expect(TestBed.inject(ViewSettings).current().sort).toBe('name');
	});

	it('leaves the standard sort of all projects as it is', async () => {
		const page = await render({ project: projectWith(FIELDS.text) });
		await sortBy(page, 'due');
		await sortBy(page, FIELDS.text.id);

		expect(TestBed.inject(ViewSettings).current().sort).toBe('due');
	});

	it('names the direction only for a sort by a field', async () => {
		const page = await render({ project: projectWith(FIELDS.text) });

		expect(page.host.querySelector('#task-sort-direction')).toBeNull();

		await sortBy(page, FIELDS.text.id);

		expect(page.host.querySelector('#task-sort-direction')).not.toBeNull();

		await sortBy(page, 'due');

		expect(page.host.querySelector('#task-sort-direction')).toBeNull();
	});

	it('starts ascending when another field is chosen', async () => {
		const page = await render({ project: projectWith(FIELDS.text, FIELDS.date) });
		await sortBy(page, FIELDS.text.id);
		await click(page, 'task-sort-direction');
		await sortBy(page, FIELDS.date.id);

		expect(textOf(byId(page.host, 'task-sort-direction'))).toBe('Sortierrichtung: Aufsteigend');
	});

	it('marks the header of the sorted column', async () => {
		const page = await render({ project: projectWith(FIELDS.text, FIELDS.date) });
		const sorted = (): unknown[] =>
			headerCells(page.host)
				.filter((cell) => cell.hasAttribute('aria-sort'))
				.map((cell) => [textOf(cell), cell.getAttribute('aria-sort')]);

		expect(sorted()).toStrictEqual([]);

		await change(page, { sort: 'priority' });

		expect(sorted()).toStrictEqual([['Priorität', 'descending']]);

		await change(page, { sort: 'due' });

		expect(sorted()).toStrictEqual([['Fällig', 'ascending']]);

		await sortBy(page, FIELDS.date.id);

		expect(sorted()).toStrictEqual([['Termin', 'ascending']]);

		await click(page, 'task-sort-direction');

		expect(sorted()).toStrictEqual([['Termin', 'descending']]);
	});
});

const columnOf = ({ id }: ListField): string => `task-column-${id}`;

describe('the focus in the toolbar after a reload', () => {
	afterEach(() => {
		document.body.replaceChildren();
	});

	it.each([
		{
			focused: 'task-sort-direction',
			left: [FIELDS.text],
			name: 'the direction of a deleted field',
			next: 'task-sort',
		},
		{
			focused: columnOf(FIELDS.amount),
			left: [FIELDS.text],
			name: 'the choice of a deleted field',
			next: 'task-columns-button',
		},
		{
			focused: columnOf(FIELDS.amount),
			left: [],
			name: 'the choice of the last field',
			next: 'task-sort',
		},
		{ focused: 'task-columns-button', left: [], name: 'the columns', next: 'task-sort' },
		{
			focused: columnOf(FIELDS.amount),
			left: [FIELDS.amount],
			name: 'nothing, as the field is still there',
			next: columnOf(FIELDS.amount),
		},
	])('goes on to #$next from $name', async ({ focused, left, next }) => {
		const page = await render({ project: projectWith(FIELDS.text, FIELDS.amount) });
		await sortBy(page, FIELDS.amount.id);
		await click(page, 'task-columns-button');
		byId(page.host, focused).focus();

		expect(document.activeElement?.id).toBe(focused);

		await deliver(page, projectWith(...left));

		expect(document.activeElement?.id).toBe(next);
	});

	it('leaves a focus outside the toolbar alone', async () => {
		const page = await render({ project: projectWith(FIELDS.text) });
		const link = byId(page.host, `task-link-${TASKS.gutter}`);
		link.focus();
		await deliver(page, projectWith());

		expect(document.activeElement).toBe(link);
	});

	it('does not open the columns by itself when fields come back', async () => {
		const page = await render({ project: projectWith(FIELDS.text) });
		await click(page, 'task-columns-button');
		await deliver(page, projectWith());
		await deliver(page, projectWith(FIELDS.text));

		expect(page.host.querySelector('#task-columns')).toBeNull();
		expect(byId(page.host, 'task-columns-button').getAttribute('aria-expanded')).toBe('false');
	});
});
