import { applicationConfig } from '@storybook/angular-vite';
import { expect } from 'storybook/test';

import { TaskActions } from '#/tasks/task-actions';
import { TaskMessagesComponent } from '#/tasks/task-messages';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const actions = {
	notice: () => ({ key: 'tasks.list.completed', name: 'Hecke schneiden' }) as const,
	problems: () => [{ key: 'a', takesFocus: false, text: 'Dachrinne reinigen' }],
};

const meta = preview.meta({
	component: TaskMessagesComponent,
	decorators: [applicationConfig({ providers: [{ provide: TaskActions, useValue: actions }] })],
	title: 'Tasks/Messages',
});

export const NoticeAndRefusal = meta.story({
	async play({ canvas }) {
		await expect(canvas.getByRole('status')).toHaveTextContent(
			t('tasks.list.completed', { name: 'Hecke schneiden' }),
		);
		await expect(canvas.getByRole('alert')).toHaveTextContent('Dachrinne reinigen');
	},
});
