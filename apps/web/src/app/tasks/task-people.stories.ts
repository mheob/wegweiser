import { expect } from 'storybook/test';

import { TaskPeopleComponent } from '#/tasks/task-people';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	args: {
		people: [
			{ active: true, id: '1', name: 'Erika Beispiel' },
			{ active: false, id: '2', name: 'Max Muster' },
		],
	},
	component: TaskPeopleComponent,
	title: 'Tasks/Task people',
});

export const People = meta.story({
	async play({ canvas }) {
		await expect(canvas.getAllByRole('listitem')).toHaveLength(2);
		await expect(canvas.getByText(t('tasks.person.inactive'))).toBeVisible();
	},
});
