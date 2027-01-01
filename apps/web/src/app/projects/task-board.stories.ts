import { applicationConfig } from '@storybook/angular-vite';
import type { ProjectDetail } from '@wegweiser/shared';
import { expect, userEvent, waitFor } from 'storybook/test';

import { ProjectPage } from '#/projects/project-page';
import { EXAMPLE_PROJECT, SECTIONS } from '#/projects/testing/example-project';
import { projectWith } from '#/projects/testing/fields-project';
import { LONG_PROJECT } from '#/projects/testing/long-project';
import {
	type ProjectPageOptions,
	projectPageProviders,
} from '#/projects/testing/project-page-providers';
import { FIELDS } from '#/tasks/testing/example-fields';
import { dragOnto, found } from '#/tasks/testing/story-drag';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** More columns than fit beside each other. */
const WIDE_PROJECT: ProjectDetail = {
	...EXAMPLE_PROJECT,
	sections: [
		...EXAMPLE_PROJECT.sections,
		{ id: SECTIONS.todo.replaceAll('1', '5'), name: 'Wartet auf Angebot' },
		{ id: SECTIONS.todo.replaceAll('1', '6'), name: 'Zurückgestellt' },
	],
};

/**
 * The whole page with the board chosen: the board takes its changes and messages from the page.
 *
 * @param options - The project and how task changes are answered.
 * @returns The decorator with the providers of the page.
 */
const setup = (options: ProjectPageOptions = {}): ReturnType<typeof applicationConfig> =>
	applicationConfig({ providers: projectPageProviders({ view: 'board', ...options }) });

const columnsOf = (canvasElement: HTMLElement): DOMRect[] =>
	[...canvasElement.querySelectorAll('.board-column')].map((column) =>
		column.getBoundingClientRect(),
	);

const meta = preview.meta({
	component: ProjectPage,
	title: 'Projects/Task board',
});

/** Side by side above 960 px; only the board scrolls sideways when the columns do not fit. */
export const Writer = meta.story({
	decorators: [setup({ project: WIDE_PROJECT })],
	async play({ canvas, canvasElement }) {
		await expect(canvas.getByRole('tab', { name: t('tasks.view.board') })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await expect(canvas.getByRole('link', { name: 'Dachrinne reinigen' })).toBeVisible();
		await expect(canvas.getByText(t('status.overdue'))).toBeVisible();
		await expect(canvas.getByText(t('tasks.board.count', { count: 2 }))).toBeVisible();

		const columns = columnsOf(canvasElement);
		await expect(columns).toHaveLength(5);
		await expect(new Set(columns.map(({ top }) => top)).size).toBe(1);
		const board = found(canvasElement.querySelector('.board'));
		await expect(board.scrollWidth).toBeGreaterThan(board.clientWidth);
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
	},
});

export const MoveMenu = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		const [first] = canvas.getAllByRole('button', { name: t('tasks.move.button') });
		first.focus();
		await userEvent.keyboard('{Enter}');
		const name = t('tasks.move.section', { name: 'In Arbeit' });
		await expect(await canvas.findByRole('button', { name })).toBeVisible();
		await userEvent.keyboard('{Escape}');
		await waitFor(async () => expect(canvas.queryByRole('button', { name })).toBeNull());
		await expect(first).toHaveFocus();
	},
});

/** Dragging a card by its grip shows where it would go; the drop moves it. */
export const Dragging = meta.story({
	decorators: [setup()],
	async play({ canvas, canvasElement }) {
		const [grip] = canvasElement.querySelectorAll('[data-drag-grip]');
		const card = found(
			canvas.getByRole('link', { name: 'Angebot Gärtner einholen' }).closest('li'),
		);
		await dragOnto(found(grip), card, found(card.closest('section')));
		await waitFor(async () =>
			expect(
				canvas.getByText(t('tasks.list.moved', { name: 'Dachrinne reinigen' })),
			).toBeInTheDocument(),
		);
	},
});

export const Reader = meta.story({
	decorators: [setup({ project: { ...EXAMPLE_PROJECT, level: 'read' } })],
	async play({ canvas, canvasElement }) {
		await expect(canvas.getByRole('link', { name: 'Hecke schneiden' })).toBeVisible();
		await expect(canvasElement.querySelector('[draggable="true"]')).toBeNull();
		await expect(canvas.queryByRole('button', { name: t('tasks.move.button') })).toBeNull();
		await expect(canvas.queryByLabelText(t('tasks.list.add'))).toBeNull();
	},
});

/** Long names wrap inside their column. */
export const LongNames = meta.story({
	decorators: [setup({ project: LONG_PROJECT })],
	async play({ canvasElement }) {
		for (const column of canvasElement.querySelectorAll('.board-column')) {
			// oxlint-disable-next-line no-await-in-loop -- one after the other
			await expect(column.scrollWidth).toBeLessThanOrEqual(column.clientWidth);
		}
	},
});

/** On a phone with large text one column follows the other, and nothing scrolls sideways. */
export const LongNamesNarrow = meta.story({
	beforeEach() {
		document.documentElement.dataset['textsize'] = 'large';
		return () => {
			delete document.documentElement.dataset['textsize'];
		};
	},
	decorators: [setup({ project: LONG_PROJECT })],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas, canvasElement }) {
		const [menu] = canvas.getAllByRole('button', { name: t('tasks.move.button') });
		await userEvent.click(menu);
		const [first, second] = columnsOf(canvasElement);
		await expect(found(second).top).toBeGreaterThanOrEqual(found(first).bottom);
		const board = found(canvasElement.querySelector('.board'));
		await expect(board.scrollWidth).toBeLessThanOrEqual(board.clientWidth);
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
	},
});

/** The board sorts by a field as the list does, and shows none of them on its cards. */
export const SortedByField = meta.story({
	decorators: [setup({ project: projectWith(FIELDS.amount) })],
	async play({ canvas, canvasElement }) {
		await userEvent.selectOptions(canvas.getByLabelText(t('tasks.view.sort')), FIELDS.amount.id);
		const column = found(canvasElement.querySelector('.board-column'));
		await expect(
			[...column.querySelectorAll('li a')].map((link) => link.textContent),
		).toStrictEqual(['Hecke schneiden', 'Dachrinne reinigen']);
		await expect(found(canvasElement.querySelector('.board'))).not.toHaveTextContent(
			FIELDS.amount.name,
		);
	},
});
