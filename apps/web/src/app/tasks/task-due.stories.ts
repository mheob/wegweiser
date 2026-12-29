import { expect } from 'storybook/test';

import { TaskDueComponent } from '#/tasks/task-due';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	args: { due: '2000-01-15', overdue: true },
	component: TaskDueComponent,
	title: 'Tasks/Due date',
});

export const Overdue = meta.story({
	async play({ canvas }) {
		await expect(canvas.getByText(/2000/u)).toBeVisible();
		await expect(canvas.getByText(t('status.overdue'))).toBeVisible();
	},
});

export const WithoutDate = meta.story({
	args: { due: null, overdue: false },
	async play({ canvas }) {
		await expect(canvas.getByText(t('tasks.due.none'))).toBeVisible();
	},
});
