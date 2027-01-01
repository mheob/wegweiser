import { applicationConfig } from '@storybook/angular-vite';
import { type ProjectField, registerProjectSettingsTexts } from '@wegweiser/shared';
import { expect, userEvent, waitFor } from 'storybook/test';

import { FIELDS, OPTIONS } from '#/fields/testing/example-fields';
import { type FieldsAnswers, provideFields } from '#/fields/testing/fake-fields-api';
import { FieldOptionsComponent } from '#/projects/field-options';
import { EXAMPLE_PROJECT } from '#/projects/testing/example-project';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const PLACE: ProjectField = {
	id: FIELDS.place,
	name: 'Ort',
	options: [
		{ id: OPTIONS.cellar, name: 'Keller', used: 2 },
		{ id: OPTIONS.stairs, name: 'Treppenhaus', used: 1 },
	],
	type: 'choice',
	used: 3,
};

function setup(answers: FieldsAnswers = {}): ReturnType<typeof applicationConfig> {
	return applicationConfig({ providers: [provideProjects(), provideFields([PLACE], answers)] });
}

const meta = preview.meta({
	args: { field: PLACE, projectId: EXAMPLE_PROJECT.id },
	beforeEach() {
		registerProjectSettingsTexts();
	},
	component: FieldOptionsComponent,
	title: 'Projects/Field options',
});

export const NoOptions = meta.story({
	args: { field: { ...PLACE, options: [] } },
	decorators: [setup()],
	async play({ canvas }) {
		await expect(
			canvas.getByRole('group', { name: t('projects.options.heading', { name: 'Ort' }) }),
		).toBeVisible();
		await expect(canvas.getByText(t('projects.options.none'))).toBeVisible();
		await userEvent.type(
			canvas.getByLabelText(t('projects.options.new', { name: 'Ort' })),
			'Garten{Enter}',
		);
		await waitFor(async () =>
			expect(canvas.getByRole('status')).toHaveTextContent(
				t('projects.options.added', { name: 'Garten' }),
			),
		);
	},
});

export const Refused = meta.story({
	decorators: [setup({ change: { error: 'name_taken', ok: false } })],
	async play({ canvas }) {
		const name = canvas.getByLabelText(t('projects.options.nameOf', { name: 'Keller' }));
		await userEvent.clear(name);
		await userEvent.type(name, 'Treppenhaus{Enter}');
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			t('projects.problem.nameTaken'),
		);
		await expect(name).toHaveValue('Treppenhaus');
		await expect(name).toHaveAccessibleDescription(t('projects.problem.nameTaken'));
	},
});

export const Archived = meta.story({
	args: { archived: true },
	decorators: [setup()],
	async play({ canvas }) {
		for (const field of canvas.getAllByRole('textbox')) {
			// oxlint-disable-next-line eslint/no-await-in-loop -- one field after the other
			await expect(field).toHaveAttribute('readonly');
		}
		await userEvent.click(
			canvas.getByRole('button', {
				name: t('projects.options.deleteLabel', { field: 'Ort', name: 'Keller' }),
			}),
		);
		await expect(canvas.queryByRole('dialog')).toBeNull();
	},
});
