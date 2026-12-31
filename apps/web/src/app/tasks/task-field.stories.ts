import { expect, fn, userEvent } from 'storybook/test';

import { FIELDS, OPTIONS } from '#/fields/testing/example-fields';
import { TASK_FIELDS } from '#/fields/testing/example-task-fields';
import { TaskFieldComponent } from '#/tasks/task-field';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const [TEXT] = TASK_FIELDS;
const AMOUNT = TASK_FIELDS.find(({ id }) => id === FIELDS.cost) ?? TEXT;
const DATE = TASK_FIELDS.find(({ id }) => id === FIELDS.inspection) ?? TEXT;
const CHOICE = TASK_FIELDS.find(({ id }) => id === FIELDS.place) ?? TEXT;
const PLACES = [
	{ id: OPTIONS.cellar, text: 'Keller' },
	{ id: OPTIONS.stairs, text: 'Treppenhaus' },
];
const REFUSED = 'Der Betrag ist noch nicht gespeichert.';

const meta = preview.meta({
	args: { left: fn<() => void>(), picked: fn<() => void>(), typed: fn<() => void>() },
	component: TaskFieldComponent,
	title: 'Tasks/Task field',
});

export const Text = meta.story({
	args: { field: TEXT, text: 'AZ 12/2027' },
	async play({ args, canvas }) {
		const field = canvas.getByRole('textbox', { name: 'Aktenzeichen' });
		await expect(field).toHaveValue('AZ 12/2027');
		await userEvent.type(field, '-B{Enter}');
		await expect(args.typed).toHaveBeenCalledWith(field);
		await expect(args.left).toHaveBeenCalledOnce();
		await expect(field).toHaveFocus();
	},
});

/** The lines of a paste become one, with a blank between them. */
export const PastedLines = meta.story({
	args: { field: TEXT },
	async play({ args, canvas }) {
		const field = canvas.getByRole('textbox', { name: 'Aktenzeichen' });
		await userEvent.click(field);
		await userEvent.paste('AZ 12\r\nBlatt 3\n');
		await expect(field).toHaveValue('AZ 12 Blatt 3');
		await expect(args.typed).toHaveBeenCalledWith(field);
	},
});

export const AmountRefused = meta.story({
	args: { field: AMOUNT, problem: REFUSED, text: '12.5' },
	async play({ canvas }) {
		const field = canvas.getByRole('textbox', {
			name: t('tasks.fields.amountLabel', { name: 'Kosten' }),
		});
		await expect(field).toHaveAccessibleDescription(REFUSED);
		await expect(field).toBeInvalid();
		await expect(canvas.getByRole('alert')).toHaveTextContent(REFUSED);
	},
});

export const DateField = meta.story({
	args: { field: DATE, text: '2027-01-08' },
	async play({ canvas }) {
		await expect(canvas.getByLabelText('Letzte Prüfung')).toHaveValue('2027-01-08');
	},
});

export const Choice = meta.story({
	args: { chosen: OPTIONS.stairs, field: CHOICE, options: PLACES },
	async play({ args, canvas }) {
		const field = canvas.getByRole('combobox', { name: 'Ort' });
		await expect(field).toHaveDisplayValue('Treppenhaus');
		await userEvent.selectOptions(field, 'Keller');
		await expect(args.picked).toHaveBeenLastCalledWith(OPTIONS.cellar);
		await userEvent.selectOptions(field, t('tasks.fields.none'));
		await expect(args.picked).toHaveBeenLastCalledWith(null);
	},
});
