import { applicationConfig } from '@storybook/angular-vite';
import { expect } from 'storybook/test';

import { EXAMPLE_PROJECT, exampleTask, TASKS } from '#/projects/testing/example-project';
import { projectPageProviders } from '#/projects/testing/project-page-providers';
import { TaskNameComponent } from '#/tasks/task-name';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const [task = exampleTask(TASKS.gutter, 'Dachrinne reinigen')] = EXAMPLE_PROJECT.tasks;

const meta = preview.meta({
	args: { done: false, movable: true, task, writable: true },
	component: TaskNameComponent,
	decorators: [applicationConfig({ providers: projectPageProviders() })],
	title: 'Tasks/Task name',
});

export const Writer = meta.story({
	async play({ canvas }) {
		await expect(
			canvas.getByRole('checkbox', { name: t('tasks.list.done', { name: 'Dachrinne reinigen' }) }),
		).not.toBeChecked();
		await expect(canvas.getByText(t('tasks.list.subtasks', { done: 1, total: 3 }))).toBeVisible();
	},
});

export const Reader = meta.story({
	args: { movable: false, writable: false },
	async play({ canvas }) {
		await expect(canvas.getByRole('link', { name: 'Dachrinne reinigen' })).toBeVisible();
		await expect(canvas.queryByRole('checkbox')).toBeNull();
	},
});

export const Commented = meta.story({
	args: { task: { ...task, commentCount: 2 } },
	async play({ canvas }) {
		await expect(canvas.getByText('2')).toBeVisible();
		await expect(canvas.getByText(t('tasks.comments.count', { count: 2 }))).toBeInTheDocument();
	},
});

export const WithFiles = meta.story({
	args: { task: { ...task, attachmentCount: 3, commentCount: 2 } },
	async play({ canvas }) {
		await expect(canvas.getByText('3')).toBeVisible();
		await expect(canvas.getByText(t('tasks.attachments.count', { count: 3 }))).toBeInTheDocument();
		await expect(canvas.getByText(t('tasks.comments.count', { count: 2 }))).toBeInTheDocument();
	},
});
