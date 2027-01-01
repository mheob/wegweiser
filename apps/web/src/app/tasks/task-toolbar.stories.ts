import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent } from 'storybook/test';

import { EXAMPLE_PROJECT } from '#/projects/testing/example-project';
import {
	ALL_FIELDS,
	LONG_FIELD,
	projectWith,
	wideProject,
} from '#/projects/testing/fields-project';
import { projectPageProviders } from '#/projects/testing/project-page-providers';
import { TaskToolbarComponent } from '#/tasks/task-toolbar';
import { FIELDS } from '#/tasks/testing/example-fields';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const directionName = (direction: 'ascending' | 'descending'): string =>
	`${t('tasks.view.sort.direction')} ${t(`tasks.view.sort.${direction}`)}`;

const meta = preview.meta({
	component: TaskToolbarComponent,
	decorators: [applicationConfig({ providers: projectPageProviders() })],
	title: 'Tasks/Toolbar',
});

/** Without fields there is nothing to choose about them. */
export const Choices = meta.story({
	args: { project: EXAMPLE_PROJECT },
	async play({ canvas }) {
		const sort = canvas.getByLabelText(t('tasks.view.sort'));
		await userEvent.selectOptions(sort, 'due');
		await expect(sort).toHaveValue('due');
		const mine = canvas.getByRole('checkbox', { name: t('tasks.view.onlyMine') });
		await userEvent.click(mine);
		await expect(mine).toBeChecked();
		await expect(canvas.queryByRole('button')).toBeNull();
		await expect(canvas.queryByRole('group', { name: t('tasks.view.sort.fields') })).toBeNull();
	},
});

export const WithFields = meta.story({
	args: { project: projectWith(...ALL_FIELDS) },
	async play({ canvas }) {
		const sort = canvas.getByLabelText(t('tasks.view.sort'));
		await userEvent.selectOptions(sort, FIELDS.date.id);
		await expect(sort).toHaveValue(FIELDS.date.id);
		await userEvent.click(canvas.getByRole('button', { name: directionName('ascending') }));
		await expect(canvas.getByRole('button', { name: directionName('descending') })).toBeVisible();

		await userEvent.selectOptions(sort, 'name');
		await expect(canvas.queryByRole('button', { name: directionName('descending') })).toBeNull();
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.view.columns') }));
		await expect(canvas.getByRole('group', { name: t('tasks.view.columns') })).toBeVisible();
	},
});

/** The select stays inside the page although the name of a field does not. */
export const LongNamesNarrow = meta.story({
	args: { project: wideProject() },
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		await userEvent.selectOptions(canvas.getByLabelText(t('tasks.view.sort')), LONG_FIELD.id);
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.view.columns') }));
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
	},
});
