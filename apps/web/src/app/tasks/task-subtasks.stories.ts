/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { exampleTask } from '#/projects/testing/example-project';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { TaskRouteState } from '#/tasks/task-route-state';
import { TaskSaves } from '#/tasks/task-saves';
import { TaskSubtasksComponent } from '#/tasks/task-subtasks';
import { CHILD_ID, exampleDetail } from '#/tasks/testing/example-task';
import { provideTasks, type TasksAnswers } from '#/tasks/testing/fake-tasks-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const LONG = 'Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme';

/**
 * @param answers - How changes are answered.
 * @returns The decorator with the providers of the block.
 */
function setup(answers: TasksAnswers = {}): ReturnType<typeof applicationConfig> {
	return applicationConfig({
		providers: [
			provideProjects(),
			provideTasks(answers),
			provideFakeSession(BOARD_ME),
			provideRouter([]),
			TaskRouteState,
			TaskSaves,
		],
	});
}

const meta = preview.meta({
	args: { editable: true, task: exampleDetail() },
	component: TaskSubtasksComponent,
	title: 'Tasks/Sub-tasks',
});

export const Writer = meta.story({
	decorators: [setup({ refuse: 'forbidden' })],
	async play({ canvas }) {
		const box = canvas.getByRole('checkbox', {
			name: t('tasks.list.done', { name: 'Laub entfernen' }),
		});
		await userEvent.click(box);
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			t('projects.problem.forbidden'),
		);
		await expect(box).not.toBeChecked();
	},
});

export const Reader = meta.story({
	args: { editable: false },
	decorators: [setup()],
	async play({ canvas, canvasElement }) {
		await expect(canvasElement.querySelectorAll('input')).toHaveLength(0);
		await expect(canvas.getByRole('link', { name: 'Laub entfernen' })).toBeVisible();
	},
});

export const LongNamesNarrow = meta.story({
	args: {
		task: exampleDetail({
			children: [exampleTask(CHILD_ID, `${LONG}${LONG}`, { sectionId: null })],
		}),
	},
	decorators: [setup()],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas, canvasElement }) {
		await expect(canvas.getByRole('link', { name: `${LONG}${LONG}` })).toBeVisible();
		await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
	},
});
