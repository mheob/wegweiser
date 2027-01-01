import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { type ProjectField, registerProjectSettingsTexts } from '@wegweiser/shared';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { EXAMPLE_FIELDS, FIELDS_WITHOUT_AMOUNTS } from '#/fields/testing/example-fields';
import { type FieldsAnswers, provideFields } from '#/fields/testing/fake-fields-api';
import { FieldSettingsComponent } from '#/projects/field-settings';
import { EXAMPLE_PROJECT } from '#/projects/testing/example-project';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const REPEATS = 20;
const LONG = 'Dach'.repeat(REPEATS);

const LONG_FIELDS: readonly ProjectField[] = FIELDS_WITHOUT_AMOUNTS.map(
	({ id, name, options, type, used }) => ({
		id,
		name: `${name} ${LONG}`,
		options: options.map((option) => ({
			id: option.id,
			name: `${option.name} ${LONG}`,
			used: option.used,
		})),
		type,
		used,
	}),
);

function setup(
	fields: readonly ProjectField[] = EXAMPLE_FIELDS,
	answers: FieldsAnswers = {},
): ReturnType<typeof applicationConfig> {
	return applicationConfig({
		providers: [provideProjects(), provideFields(fields, answers), provideRouter([])],
	});
}

const nameOf = (name: string): string => t('projects.fields.nameOf', { name });
const optionOf = (name: string): string => t('projects.options.nameOf', { name });

const meta = preview.meta({
	args: { project: { ...EXAMPLE_PROJECT, level: 'manage' } },
	beforeEach() {
		registerProjectSettingsTexts();
	},
	component: FieldSettingsComponent,
	title: 'Projects/Field settings',
});

/** The first field, added by keyboard only. */
export const Empty = meta.story({
	decorators: [setup([])],
	async play({ canvas }) {
		await expect(canvas.getByText(t('projects.fields.none'))).toBeVisible();
		await userEvent.type(canvas.getByLabelText(t('projects.fields.name')), 'Kosten{Enter}');
		const type = canvas.getByLabelText(t('projects.fields.type'));
		await expect(type).toHaveFocus();
		await expect(type).toHaveAccessibleDescription(
			`${t('projects.fields.typeHint')} ${t('projects.fields.typeError')}`,
		);
		await userEvent.selectOptions(type, 'amount');
		await userEvent.tab();
		await expect(canvas.getByRole('button', { name: t('projects.fields.add') })).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		await expect(await canvas.findByLabelText(nameOf('Kosten'))).toHaveAccessibleDescription(
			t('projects.fields.typeOf', { type: t('projects.fieldType.amount') }),
		);
	},
});

/** Renaming, moving and deleting by keyboard: the focus stays where the person works. */
export const AllTypes = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		const name = canvas.getByLabelText(nameOf('Aktenzeichen'));
		await userEvent.clear(name);
		await userEvent.type(name, 'Vorgang{Enter}');
		await waitFor(async () => expect(canvas.getByLabelText(nameOf('Vorgang'))).toHaveFocus());
		await expect(canvas.getByText(t('projects.settings.saved'))).toBeVisible();
	},
});

export const Move = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		const down = { name: t('projects.fields.downLabel', { name: 'Aktenzeichen' }) };
		canvas.getByRole('button', down).focus();
		await userEvent.keyboard('{Enter}');
		await waitFor(async () => {
			await expect(canvas.getAllByRole('textbox')[1]).toHaveValue('Aktenzeichen');
			await expect(canvas.getByRole('button', down)).toHaveFocus();
			await expect(canvas.getByRole('button', down)).toHaveAttribute('aria-disabled', 'false');
		});
	},
});

export const Delete = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		canvas.getByRole('button', { name: t('projects.fields.deleteLabel', { name: 'Ort' }) }).focus();
		await userEvent.keyboard('{Enter}');
		await expect(
			canvas.getByRole('dialog', { name: t('projects.fields.deleteTitle', { name: 'Ort' }) }),
		).toHaveAccessibleDescription(t('projects.fields.deleteText', { count: 3 }));
		await userEvent.tab();
		await userEvent.keyboard('{Enter}');
		await waitFor(async () => expect(canvas.queryByLabelText(nameOf('Ort'))).toBeNull());
		await expect(canvas.getByLabelText(nameOf('Vor Ort dabei'))).toHaveFocus();
	},
});

export const Options = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		const options = within(
			canvas.getByRole('group', { name: t('projects.options.heading', { name: 'Ort' }) }),
		);
		await userEvent.type(
			options.getByLabelText(t('projects.options.new', { name: 'Ort' })),
			'Garten{Enter}',
		);
		await expect(await options.findByLabelText(optionOf('Garten'))).toBeVisible();

		const up = { name: t('projects.options.upLabel', { field: 'Ort', name: 'Garten' }) };
		options.getByRole('button', up).focus();
		await userEvent.keyboard('{Enter}');
		await waitFor(async () => {
			await expect(options.getAllByRole('textbox')[2]).toHaveValue('Garten');
			await expect(options.getByRole('button', up)).toHaveFocus();
		});
	},
});

export const DeleteOption = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		await userEvent.click(
			canvas.getByRole('button', {
				name: t('projects.options.deleteLabel', { field: 'Ort', name: 'Keller' }),
			}),
		);
		await expect(canvas.getByRole('dialog')).toHaveAccessibleDescription(
			t('projects.options.deleteText', { count: 2 }),
		);
		await userEvent.click(
			within(canvas.getByRole('dialog')).getByRole('button', {
				name: t('projects.settings.delete'),
			}),
		);
		await waitFor(async () => expect(canvas.getByLabelText(optionOf('Treppenhaus'))).toHaveFocus());
	},
});

/** Someone fills the field in on more tasks while the dialog is open. */
export const UsedMeanwhile = meta.story({
	decorators: [setup(EXAMPLE_FIELDS, { usedMeanwhile: 5 })],
	async play({ canvas }) {
		await userEvent.click(
			canvas.getByRole('button', {
				name: t('projects.fields.deleteLabel', { name: 'Zählerstand in kWh' }),
			}),
		);
		const dialog = canvas.getByRole('dialog');
		await expect(dialog).toHaveAccessibleDescription(t('projects.fields.deleteText', { count: 1 }));
		const confirm = within(dialog).getByRole('button', { name: t('projects.settings.delete') });
		await userEvent.click(confirm);
		const alert = await within(dialog).findByRole('alert');
		await expect(alert).toHaveTextContent(t('projects.problem.usageChanged'));
		await expect(alert).toHaveFocus();
		await waitFor(async () =>
			expect(dialog).toHaveAccessibleDescription(t('projects.fields.deleteText', { count: 5 })),
		);
	},
});

export const AmountWithoutRight = meta.story({
	decorators: [setup(FIELDS_WITHOUT_AMOUNTS)],
	async play({ canvas }) {
		const button = canvas.getByRole('button', {
			name: t('projects.fields.deleteLabel', { name: 'Kosten' }),
		});
		await expect(button).toHaveAttribute('aria-disabled', 'true');
		await expect(button).toHaveAccessibleDescription(t('projects.fields.deleteAmount'));
		await expect(canvas.getByText(t('projects.fields.deleteAmount'))).toBeVisible();
		await userEvent.click(button);
		await expect(canvas.queryByRole('dialog')).toBeNull();
	},
});

export const Refused = meta.story({
	decorators: [setup(EXAMPLE_FIELDS, { change: { error: 'name_taken', ok: false } })],
	async play({ canvas }) {
		const name = canvas.getByLabelText(t('projects.fields.name'));
		await userEvent.type(name, 'Kosten');
		await userEvent.selectOptions(canvas.getByLabelText(t('projects.fields.type')), 'number');
		await userEvent.click(canvas.getByRole('button', { name: t('projects.fields.add') }));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			t('projects.problem.nameTaken'),
		);
		await expect(name).toHaveValue('Kosten');
	},
});

export const Archived = meta.story({
	args: { project: { ...EXAMPLE_PROJECT, archived: true, level: 'manage' } },
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getByLabelText(nameOf('Kosten'))).toHaveAttribute('readonly');
		await expect(canvas.getByLabelText(t('projects.fields.type'))).toBeDisabled();
		await expect(canvas.getByRole('button', { name: t('projects.fields.add') })).toHaveAttribute(
			'aria-disabled',
			'true',
		);
	},
});

export const LongNamesNarrow = meta.story({
	beforeEach() {
		document.documentElement.dataset['textsize'] = 'large';
		return () => {
			delete document.documentElement.dataset['textsize'];
		};
	},
	decorators: [setup(LONG_FIELDS)],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		await expect(canvas.getByText(t('projects.fields.typeHint'))).toBeVisible();
		await userEvent.click(canvas.getByRole('button', { name: t('help.hint.amountField.label') }));
		await expect(canvas.getByText(t('help.hint.amountField.text'))).toBeVisible();
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
			document.documentElement.clientWidth,
		);
	},
});
