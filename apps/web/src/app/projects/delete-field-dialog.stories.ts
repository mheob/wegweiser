import { registerProjectSettingsTexts } from '@wegweiser/shared';
import { expect, fn, userEvent, waitFor } from 'storybook/test';

import { DeleteFieldDialogComponent } from '#/projects/delete-field-dialog';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	args: {
		confirmed: fn<() => void>(),
		dismissed: fn<() => void>(),
		name: 'Kosten',
		used: 4,
	},
	beforeEach() {
		registerProjectSettingsTexts();
	},
	component: DeleteFieldDialogComponent,
	title: 'Projects/Delete field dialog',
});

export const Field = meta.story({
	async play({ args, canvas }) {
		await expect(canvas.getByRole('dialog')).toHaveAccessibleDescription(
			t('projects.fields.deleteText', { count: 4 }),
		);
		await userEvent.click(canvas.getByRole('button', { name: t('projects.settings.delete') }));
		await expect(args.confirmed).toHaveBeenCalledOnce();
	},
});

export const OptionWithoutTasks = meta.story({
	args: { field: 'Ort', name: 'Keller', used: 0 },
	async play({ args, canvas }) {
		await expect(
			canvas.getByRole('dialog', {
				name: t('projects.options.deleteTitle', { field: 'Ort', name: 'Keller' }),
			}),
		).toHaveAccessibleDescription(t('projects.options.deleteText', { count: 0 }));
		await userEvent.click(canvas.getByRole('button', { name: t('projects.cancel') }));
		await waitFor(async () => expect(args.dismissed).toHaveBeenCalledOnce());
	},
});

/** The right to see amounts went away while the dialog was open. */
export const WithoutRight = meta.story({
	args: { used: null },
	async play({ args, canvas }) {
		await expect(canvas.getByRole('dialog')).toHaveAccessibleDescription(
			t('projects.fields.deleteAmount'),
		);
		const confirm = canvas.getByRole('button', { name: t('projects.settings.delete') });
		await expect(confirm).toHaveAttribute('aria-disabled', 'true');
		await userEvent.click(confirm);
		await expect(args.confirmed).not.toHaveBeenCalled();
	},
});

export const Busy = meta.story({
	args: { busy: true },
	async play({ args, canvas }) {
		await userEvent.keyboard('{Escape}');
		await userEvent.click(canvas.getByRole('button', { name: t('projects.cancel') }));
		await expect(canvas.getByRole('dialog')).toBeVisible();
		await expect(args.dismissed).not.toHaveBeenCalled();
	},
});
