/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import type { ProjectDetail } from '@wegweiser/shared';
import { expect, userEvent, waitFor } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { TaskListComponent } from '#/projects/task-list';
import { EXAMPLE_PROJECT, exampleTask, SECTIONS, TASKS } from '#/projects/testing/example-project';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { provideTasks, type TasksAnswers } from '#/tasks/testing/fake-tasks-api';
import { memoryStorage } from '#/tasks/testing/memory-storage';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const LONG = 'Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme';

const LONG_PROJECT: ProjectDetail = {
	...EXAMPLE_PROJECT,
	sections: [
		{ id: SECTIONS.todo, name: LONG },
		{ id: SECTIONS.progress, name: `${LONG} ${LONG}` },
	],
	tasks: [
		exampleTask(TASKS.gutter, LONG, {
			due: '2000-01-15',
			priority: 'high',
			responsible: [
				{
					kind: 'person',
					person: { active: false, id: TASKS.lawn, name: `${LONG} ${LONG}` },
				},
			],
			subtasks: { done: 1, total: 12 },
		}),
		exampleTask(TASKS.hedge, `${LONG}${LONG}`),
	],
};

/**
 * @param answers - How task changes are answered.
 * @returns The decorator with the providers of the list.
 */
function setup(answers: TasksAnswers = {}): ReturnType<typeof applicationConfig> {
	return applicationConfig({
		providers: [
			provideProjects(),
			provideTasks(answers),
			provideFakeSession(BOARD_ME),
			provideRouter([]),
			{ provide: SETTINGS_STORAGE, useFactory: memoryStorage },
		],
	});
}

/**
 * What a browser fires for a drag, with the pointer just inside the upper edge of the target.
 *
 * @param target - Where it happens.
 * @param type - The kind of drag event.
 * @param dataTransfer - What is dragged.
 */
function fireDrag(target: Element, type: string, dataTransfer: DataTransfer): void {
	const clientY = target.getBoundingClientRect().top + 1;
	target.dispatchEvent(
		new DragEvent(type, { bubbles: true, cancelable: true, clientY, dataTransfer }),
	);
}

/**
 * @param element - An element the example has.
 * @returns It.
 */
function found<T>(element: T | null | undefined): T {
	if (element === null || element === undefined) throw new Error('The example has changed.');
	return element;
}

/**
 * Drags a grip onto the upper edge of a row and drops it there, checking what shows on the way.
 *
 * @param grip - The grip of the dragged task.
 * @param row - The row it goes before.
 * @param section - The section of that row.
 */
async function dragOnto(grip: Element, row: Element, section: Element): Promise<void> {
	const transfer = new DataTransfer();
	fireDrag(grip, 'dragstart', transfer);
	fireDrag(row, 'dragover', transfer);
	await waitFor(async () => expect(section).toHaveAttribute('data-drop-over'));
	const line = found(section.querySelector('.drop-line'));
	await expect(line).toBeVisible();
	await expect(
		Math.abs(line.getBoundingClientRect().top - row.getBoundingClientRect().top),
	).toBeLessThan(8);

	fireDrag(row, 'drop', transfer);
	fireDrag(grip, 'dragend', transfer);
	await waitFor(async () => {
		await expect(line).not.toBeVisible();
		await expect(section).not.toHaveAttribute('data-drop-over');
	});
}

const meta = preview.meta({
	args: { project: EXAMPLE_PROJECT },
	component: TaskListComponent,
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
	decorators: [setup({ refuse: 'project_archived' })],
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
	args: { project: { ...EXAMPLE_PROJECT, level: 'read' } },
	decorators: [setup()],
	async play({ canvas, canvasElement }) {
		await expect(canvasElement.querySelector('[draggable="true"]')).toBeNull();
		await expect(canvas.queryByRole('checkbox', { name: /Hecke/u })).toBeNull();
		await expect(canvas.queryByRole('button', { name: t('tasks.move.button') })).toBeNull();
		await expect(canvas.queryByLabelText(t('tasks.list.add'))).toBeNull();
	},
});

/** Very long names without spaces wrap on a phone with large text, the move menu included. */
export const LongNamesNarrow = meta.story({
	args: { project: LONG_PROJECT },
	beforeEach() {
		document.documentElement.dataset['textsize'] = 'large';
		return () => {
			delete document.documentElement.dataset['textsize'];
		};
	},
	decorators: [setup()],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		const [first] = canvas.getAllByRole('button', { name: t('tasks.move.button') });
		await userEvent.click(first);
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
	},
});
