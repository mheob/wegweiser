/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { TaskPanelComponent } from '#/tasks/task-panel';
import { TaskRouteState } from '#/tasks/task-route-state';
import { exampleDetail } from '#/tasks/testing/example-task';
import { provideTasks, type TasksAnswers } from '#/tasks/testing/fake-tasks-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const LONG = 'Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme';

/**
 * @param answers - How changes are answered.
 * @returns The decorator with the providers of the panel.
 */
function setup(answers: TasksAnswers = {}): ReturnType<typeof applicationConfig> {
	return applicationConfig({
		providers: [
			provideProjects(),
			provideTasks(answers),
			provideFakeSession(BOARD_ME),
			provideRouter([]),
			TaskRouteState,
		],
	});
}

const meta = preview.meta({
	args: { task: exampleDetail() },
	component: TaskPanelComponent,
	title: 'Tasks/Task panel',
});

export const Writer = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getByLabelText(t('tasks.panel.name'))).toHaveValue('Dachrinne reinigen');
		await expect(canvas.getByRole('link', { name: 'https://example.org/angebot' })).toBeVisible();
		await expect(canvas.getByRole('button', { name: t('tasks.panel.delete') })).toBeVisible();
	},
});

export const RefusedSave = meta.story({
	decorators: [setup({ refuse: 'request_failed' })],
	async play({ canvas }) {
		const name = canvas.getByLabelText(t('tasks.panel.name'));
		await userEvent.clear(name);
		await userEvent.type(name, 'Rinne');
		await userEvent.tab();
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('projects.problem.other'));
		await expect(name).toHaveValue('Rinne');
		await expect(canvas.getByLabelText(t('tasks.column.due'))).toHaveFocus();
	},
});

export const Delete = meta.story({
	decorators: [setup({ refuse: 'forbidden' })],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.panel.delete') }));
		await expect(canvas.getByText(t('tasks.panel.deleteText'))).toBeVisible();
		const dialog = within(canvas.getByRole('dialog'));
		await userEvent.click(dialog.getByRole('button', { name: t('tasks.panel.delete') }));
		await waitFor(async () =>
			expect(canvas.getByRole('alert')).toHaveTextContent(t('projects.problem.forbidden')),
		);
	},
});

export const DuplicateRefused = meta.story({
	decorators: [setup({ refuse: 'forbidden' })],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.duplicate.action') }));
		const dialog = within(canvas.getByRole('dialog'));
		await userEvent.click(dialog.getByRole('button', { name: t('tasks.duplicate.confirm') }));
		await expect(await dialog.findByRole('alert')).toHaveTextContent(
			t('projects.problem.forbidden'),
		);
	},
});

export const Reader = meta.story({
	args: { task: exampleDetail({ level: 'read' }) },
	decorators: [setup()],
	async play({ canvas, canvasElement }) {
		await expect(canvasElement.querySelectorAll('input, select, textarea')).toHaveLength(0);
		await expect(canvas.getByText('Laub entfernen')).toBeVisible();
	},
});

export const LongNamesNarrow = meta.story({
	args: {
		task: exampleDetail({
			description: `${LONG}${LONG} https://example.org/${LONG}`,
			name: `${LONG}${LONG}`,
		}),
	},
	decorators: [setup()],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas, canvasElement }) {
		await expect(canvas.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
	},
});
