/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';

import { ProjectPage } from '#/projects/project-page';
import { EXAMPLE_PROJECT } from '#/projects/testing/example-project';
import { allColumnsChosen, projectWith, wideProject } from '#/projects/testing/fields-project';
import { linesOf } from '#/projects/testing/lines-of';
import { LONG_PROJECT } from '#/projects/testing/long-project';
import {
	type ProjectPageOptions,
	projectPageProviders,
} from '#/projects/testing/project-page-providers';
import { FIELDS } from '#/tasks/testing/example-fields';
import { dragOnto, found } from '#/tasks/testing/story-drag';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/**
 * The whole page: the list takes its changes, notices and refusals from it.
 *
 * @param options - The project and how task changes are answered.
 * @returns The decorator with the providers of the page.
 */
const setup = (options: ProjectPageOptions = {}): ReturnType<typeof applicationConfig> =>
	applicationConfig({ providers: projectPageProviders(options) });

/** @returns The project with every field as a column. */
const wide = (): ProjectPageOptions => {
	const project = wideProject();
	return { project, storage: allColumnsChosen(project) };
};

/**
 * @param canvasElement - The story.
 * @returns For each section with tasks, where its columns start and how wide they are.
 */
const columnsOf = (canvasElement: HTMLElement): number[][] =>
	[...canvasElement.querySelectorAll('thead')].map((head) =>
		[...head.querySelectorAll('th')].flatMap((cell) => {
			const { left, width } = cell.getBoundingClientRect();
			return [Math.round(left), Math.round(width)];
		}),
	);

/**
 * @param canvasElement - The story.
 * @returns The names of the tasks of the first section.
 */
const firstNames = (canvasElement: HTMLElement): string[] =>
	[...canvasElement.querySelectorAll('section:first-of-type tbody th a')].map(
		(link) => link.textContent,
	);

const pageFits = async (): Promise<void> =>
	expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

/** The least widths, in rem. */
const LEAST = { field: 7, name: 16 } as const;
const FIELD_COUNT = 8;

/**
 * @param cell - A cell of the list.
 * @returns Its width in rem, with a pixel for rounding.
 */
function widthOf(cell: Element): number {
	const rem = Number(getComputedStyle(document.documentElement).fontSize.replace('px', ''));
	return (cell.getBoundingClientRect().width + 1) / rem;
}

const meta = preview.meta({
	component: ProjectPage,
	title: 'Projects/Task list',
});

export const Writer = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getAllByRole('heading', { level: 2 })).toHaveLength(3);
		await expect(canvas.getByRole('link', { name: 'Dachrinne reinigen' })).toBeVisible();
		await expect(canvas.getByText(t('status.overdue'))).toBeVisible();
		await expect(canvas.getAllByText(t('tasks.person.inactive'))).toHaveLength(2);
		await expect(canvas.getAllByLabelText(t('tasks.list.add'))).toHaveLength(3);
	},
});

export const MoveMenu = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		const [, second] = canvas.getAllByRole('button', { name: t('tasks.move.button') });
		second.focus();
		await userEvent.keyboard('{Enter}');
		const up = await canvas.findByRole('button', { name: t('tasks.move.up') });
		await expect(up).toBeVisible();
		await userEvent.tab();
		await expect(up).toHaveFocus();
		await userEvent.keyboard('{Escape}');
		await waitFor(async () =>
			expect(canvas.queryByRole('button', { name: t('tasks.move.up') })).toBeNull(),
		);
		await expect(second).toHaveFocus();
	},
});

/** Dragging a task by its grip shows where it would go; the drop moves it. */
export const Dragging = meta.story({
	decorators: [setup()],
	async play({ canvas, canvasElement }) {
		const grips = canvasElement.querySelectorAll('[data-drag-grip]');
		await expect(grips).toHaveLength(3);
		const hedge = found(grips[1]);
		const gutter = found(canvas.getByRole('link', { name: 'Dachrinne reinigen' }).closest('tr'));
		const section = found(gutter.closest('section'));
		await dragOnto(hedge, gutter, section);

		await waitFor(async () =>
			expect(
				canvas.getByText(t('tasks.list.moved', { name: 'Hecke schneiden' })),
			).toBeInTheDocument(),
		);
	},
});

export const Refused = meta.story({
	decorators: [setup({ answers: { refuse: 'project_archived' } })],
	async play({ canvas }) {
		const box = canvas.getByRole('checkbox', {
			name: t('tasks.list.done', { name: 'Hecke schneiden' }),
		});
		await userEvent.click(box);
		const alert = await canvas.findByRole('alert');
		await expect(alert).toHaveTextContent(
			t('tasks.list.refused', {
				name: 'Hecke schneiden',
				reason: t('projects.problem.archived'),
			}),
		);
		await waitFor(async () => expect(alert).toHaveFocus());
		await expect(box).not.toBeChecked();
	},
});

export const Reader = meta.story({
	decorators: [setup({ project: { ...EXAMPLE_PROJECT, level: 'read' } })],
	async play({ canvas, canvasElement }) {
		await expect(canvasElement.querySelector('[draggable="true"]')).toBeNull();
		await expect(canvas.queryByRole('checkbox', { name: /Hecke/u })).toBeNull();
		await expect(canvas.queryByRole('button', { name: t('tasks.move.button') })).toBeNull();
		await expect(canvas.queryByLabelText(t('tasks.list.add'))).toBeNull();
	},
});

/** Very long names without spaces wrap on a phone, the move menu included. */
export const LongNamesNarrow = meta.story({
	decorators: [setup({ project: LONG_PROJECT })],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		const [first] = canvas.getAllByRole('button', { name: t('tasks.move.button') });
		await userEvent.click(first);
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
	},
});

/** The first two fields are columns until the person chooses; those of two sections are in line. */
export const TwoFields = meta.story({
	decorators: [setup({ project: projectWith(FIELDS.text, FIELDS.amount, FIELDS.date) })],
	async play({ canvas, canvasElement }) {
		await expect(canvas.getAllByRole('columnheader', { name: FIELDS.text.name })).toHaveLength(2);
		await expect(canvas.getAllByRole('columnheader', { name: FIELDS.amount.name })).toHaveLength(2);
		await expect(canvas.queryByRole('columnheader', { name: FIELDS.date.name })).toBeNull();
		const [first, second] = columnsOf(canvasElement);
		await expect(second).toStrictEqual(first);
		// Nothing is out of sight: no stop for the keyboard, no group to read out.
		await expect(canvas.queryByRole('group', { name: t('common.sideScroll') })).toBeNull();
		await pageFits();
	},
});

/** The name stays readable, nothing runs into the next column, and only the table scrolls sideways. */
export const EightFieldsWithLongNames = meta.story({
	decorators: [setup(wide())],
	async play({ canvasElement }) {
		const [first, second] = columnsOf(canvasElement);
		await expect(second).toStrictEqual(first);
		const name = found(canvasElement.querySelector('tbody th'));
		await expect(widthOf(name)).toBeGreaterThanOrEqual(LEAST.name);
		await expect(
			canvasElement.querySelectorAll('section:first-of-type thead .task-field'),
		).toHaveLength(FIELD_COUNT);
		for (const cell of canvasElement.querySelectorAll('.task-field')) {
			// oxlint-disable-next-line no-await-in-loop -- one after the other
			await expect(widthOf(cell)).toBeGreaterThanOrEqual(LEAST.field);
			// oxlint-disable-next-line no-await-in-loop -- one after the other
			await expect(cell.scrollWidth).toBeLessThanOrEqual(cell.clientWidth);
		}
		await pageFits();
	},
});

/** Also the longest number and amount there can be stay on one line. */
export const LongestNumbers = meta.story({
	decorators: [setup(wide())],
	async play({ canvasElement }) {
		await document.fonts.ready;
		const numbers = canvasElement.querySelectorAll('td.num');
		await expect(numbers.length).toBeGreaterThan(0);
		for (const cell of numbers) {
			// oxlint-disable-next-line no-await-in-loop -- one after the other
			await expect(linesOf(cell, /\d.*\d/u)).toBe(1);
		}
	},
});

/** Also someone without a mouse reaches the columns that are out of sight. */
export const ScrollByKeyboard = meta.story({
	decorators: [setup(wide())],
	async play({ canvas, canvasElement }) {
		const scroller = found(canvasElement.querySelector('.wg-table-wrap'));
		await expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
		await waitFor(async () => expect(scroller).toHaveAttribute('tabindex', '0'));
		canvas.getByRole('button', { name: t('tasks.view.columns') }).focus();
		await userEvent.tab();
		await expect(scroller).toHaveFocus();
		await expect(scroller).toHaveAccessibleName(t('common.sideScroll'));
	},
});

export const ArchivedCompany = meta.story({
	decorators: [setup({ project: projectWith(FIELDS.provider) })],
	async play({ canvas }) {
		const cell = canvas.getByRole('cell', { name: /Alte Gärtnerei/u });
		await expect(cell).toHaveTextContent(t('providers.archived'));
	},
});

export const AllEmpty = meta.story({
	decorators: [
		setup({
			project: { ...EXAMPLE_PROJECT, fields: [FIELDS.text, FIELDS.amount] },
		}),
	],
	async play({ canvas }) {
		await expect(canvas.getAllByText(t('tasks.fields.none'))).toHaveLength(6);
	},
});

/** On a phone each field is a line with its name. */
export const EightFieldsNarrow = meta.story({
	decorators: [setup(wide())],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas, canvasElement }) {
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.view.columns') }));
		const [first, second] = canvasElement.querySelectorAll<HTMLElement>('tbody .task-field');
		await expect(first).toHaveAttribute('data-label', FIELDS.text.name);
		await expect(getComputedStyle(first, '::before').content).toContain(FIELDS.text.name);
		await expect(second.getBoundingClientRect().top).toBeGreaterThanOrEqual(
			first.getBoundingClientRect().bottom,
		);
		for (const scroller of canvasElement.querySelectorAll('.wg-table-wrap')) {
			// oxlint-disable-next-line no-await-in-loop -- one after the other
			await expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
		}
		await pageFits();
	},
});

const TWO_FIELDS = projectWith(FIELDS.text, FIELDS.amount, FIELDS.date);

/** The direction switches by keyboard and keeps the focus. */
export const SortByKeyboard = meta.story({
	decorators: [setup({ project: TWO_FIELDS })],
	async play({ canvas, canvasElement }) {
		const sort = canvas.getByLabelText(t('tasks.view.sort'));
		await userEvent.selectOptions(sort, FIELDS.amount.id);
		await expect(firstNames(canvasElement)).toStrictEqual([
			'Hecke schneiden',
			'Dachrinne reinigen',
		]);

		sort.focus();
		await userEvent.tab();
		const direction = canvas.getByRole('button', {
			name: `${t('tasks.view.sort.direction')} ${t('tasks.view.sort.ascending')}`,
		});
		await userEvent.keyboard('{Enter}');
		await expect(direction).toHaveFocus();
		await expect(direction).toHaveTextContent(t('tasks.view.sort.descending'));
		await expect(firstNames(canvasElement)).toStrictEqual([
			'Dachrinne reinigen',
			'Hecke schneiden',
		]);
	},
});

/** A tick applies at once and keeps the focus; Escape gives it back to the button. */
export const ChooseColumnsByKeyboard = meta.story({
	decorators: [setup({ project: TWO_FIELDS })],
	async play({ canvas }) {
		const button = canvas.getByRole('button', { name: t('tasks.view.columns') });
		button.focus();
		await userEvent.keyboard('{Enter}');
		await userEvent.tab();
		const box = canvas.getByRole('checkbox', { name: FIELDS.text.name });
		await userEvent.keyboard(' ');
		await expect(box).toHaveFocus();
		await expect(canvas.queryByRole('columnheader', { name: FIELDS.text.name })).toBeNull();
		await userEvent.keyboard('{Escape}');
		await expect(button).toHaveFocus();
	},
});
