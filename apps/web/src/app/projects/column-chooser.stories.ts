import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent } from 'storybook/test';

import { ColumnChooserComponent } from '#/projects/column-chooser';
import { ALL_FIELDS, projectWith, wideProject } from '#/projects/testing/fields-project';
import { projectPageProviders } from '#/projects/testing/project-page-providers';
import { FIELDS } from '#/tasks/testing/example-fields';
import preview from '#storybook/preview';

const meta = preview.meta({
	component: ColumnChooserComponent,
	decorators: [applicationConfig({ providers: projectPageProviders() })],
	title: 'Projects/Column chooser',
});

/** The first two are columns until the person chooses. */
export const Choice = meta.story({
	args: { project: projectWith(...ALL_FIELDS) },
	async play({ canvas }) {
		await expect(canvas.getByRole('checkbox', { name: FIELDS.text.name })).toBeChecked();
		await expect(canvas.getByRole('checkbox', { name: FIELDS.amount.name })).toBeChecked();
		const date = canvas.getByRole('checkbox', { name: FIELDS.date.name });
		await expect(date).not.toBeChecked();
		date.focus();
		await userEvent.keyboard(' ');
		await expect(date).toBeChecked();
		await expect(date).toHaveFocus();
	},
});

export const LongNamesNarrow = meta.story({
	args: { project: wideProject() },
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		await expect(canvas.getAllByRole('checkbox')).toHaveLength(8);
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
	},
});
