/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';

import { ProjectPage } from '#/projects/project-page';
import { EXAMPLE_PROJECT } from '#/projects/testing/example-project';
import { LONG_PROJECT } from '#/projects/testing/long-project';
import {
	type ProjectPageOptions,
	projectPageProviders,
} from '#/projects/testing/project-page-providers';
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

/** Very long names without spaces wrap on a phone with large text, the move menu included. */
export const LongNamesNarrow = meta.story({
	beforeEach() {
		document.documentElement.dataset['textsize'] = 'large';
		return () => {
			delete document.documentElement.dataset['textsize'];
		};
	},
	decorators: [setup({ project: LONG_PROJECT })],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		const [first] = canvas.getAllByRole('button', { name: t('tasks.move.button') });
		await userEvent.click(first);
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
	},
});
