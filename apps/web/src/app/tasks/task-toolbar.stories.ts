import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent } from 'storybook/test';

import { projectPageProviders } from '#/projects/testing/project-page-providers';
import { TaskToolbarComponent } from '#/tasks/task-toolbar';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	component: TaskToolbarComponent,
	decorators: [applicationConfig({ providers: projectPageProviders() })],
	title: 'Tasks/Toolbar',
});

export const Choices = meta.story({
	async play({ canvas }) {
		const sort = canvas.getByLabelText(t('tasks.view.sort'));
		await userEvent.selectOptions(sort, 'due');
		await expect(sort).toHaveValue('due');
		const mine = canvas.getByRole('checkbox', { name: t('tasks.view.onlyMine') });
		await userEvent.click(mine);
		await expect(mine).toBeChecked();
	},
});
