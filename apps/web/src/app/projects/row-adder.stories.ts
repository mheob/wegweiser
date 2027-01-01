import { ChangeDetectionStrategy, Component } from '@angular/core';
import { applicationConfig } from '@storybook/angular-vite';
import { registerProjectSettingsTexts } from '@wegweiser/shared';
import { expect, userEvent } from 'storybook/test';

import { TPipe } from '#/i18n/t-pipe';
import { RowAdderComponent } from '#/projects/row-adder';
import { exampleRows } from '#/projects/testing/example-rows';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** Holds the rows, as the lists of the settings do. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [RowAdderComponent, TPipe],
	selector: 'app-row-adder-story',
	template: `
		<app-row-adder
			[rows]="rows"
			[label]="'projects.settings.sectionName' | t"
			[action]="'projects.settings.add' | t"
			(submitted)="rows.takeNewName()"
		/>
	`,
})
class RowAdderStory {
	protected readonly rows = exampleRows();
}

const meta = preview.meta({
	beforeEach() {
		registerProjectSettingsTexts();
	},
	component: RowAdderStory,
	decorators: [applicationConfig({ providers: [provideProjects()] })],
	title: 'Projects/Row adder',
});

/** Sent empty by keyboard: the field says what is missing until something is typed. */
export const NameMissing = meta.story({
	async play({ canvas }) {
		const name = canvas.getByLabelText(t('projects.settings.sectionName'));
		await userEvent.type(name, '{Enter}');
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('projects.settings.nameError'));
		await expect(name).toHaveAccessibleDescription(t('projects.settings.nameError'));
		await userEvent.type(name, 'Geplant');
		await expect(canvas.queryByRole('alert')).toBeNull();
		await expect(canvas.getByRole('button', { name: t('projects.settings.add') })).toHaveAttribute(
			'aria-disabled',
			'false',
		);
	},
});
