import { applicationConfig, componentWrapperDecorator } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';

import { EXAMPLE_PROJECT, SECTIONS } from '#/projects/testing/example-project';
import { projectPageProviders } from '#/projects/testing/project-page-providers';
import { TaskActions } from '#/tasks/task-actions';
import { TaskAddComponent } from '#/tasks/task-add';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	args: { sectionId: SECTIONS.todo },
	component: TaskAddComponent,
	title: 'Tasks/Add task',
});

export const AsksForAName = meta.story({
	decorators: [
		componentWrapperDecorator(
			(story) => `<h2 id="section-${SECTIONS.todo}">Zu erledigen</h2>${story}`,
		),
		applicationConfig({
			providers: [
				...projectPageProviders(),
				{
					provide: TaskActions,
					useFactory: () => {
						const actions = new TaskActions();
						actions.attach({ projectId: () => EXAMPLE_PROJECT.id });
						return actions;
					},
				},
			],
		}),
	],
	async play({ canvas }) {
		const field = canvas.getByLabelText(t('tasks.list.add'));
		await userEvent.type(field, '{Enter}');
		await expect(await canvas.findByText(t('tasks.list.nameError'))).toBeVisible();
		await userEvent.type(field, 'Laub rechen{Enter}');
		await waitFor(async () => expect(canvas.queryByText(t('tasks.list.nameError'))).toBeNull());
		await expect(field).toHaveValue('');
	},
});
