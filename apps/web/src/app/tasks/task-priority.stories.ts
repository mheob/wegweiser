import { expect } from 'storybook/test';

import { TaskPriorityComponent } from '#/tasks/task-priority';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	args: { priority: 'high' },
	component: TaskPriorityComponent,
	title: 'Tasks/Priority',
});

export const High = meta.story({
	async play({ canvas, canvasElement }) {
		await expect(canvas.getByText(t('tasks.priority.high'))).toBeVisible();
		await expect(canvasElement.querySelector('use')).toHaveAttribute('href', 'icons.svg#flag');
	},
});

export const None = meta.story({
	args: { priority: 'none' },
	async play({ canvas, canvasElement }) {
		await expect(canvas.getByText(t('tasks.priority.none'))).toBeVisible();
		await expect(canvasElement.querySelector('use')).toBeNull();
	},
});
