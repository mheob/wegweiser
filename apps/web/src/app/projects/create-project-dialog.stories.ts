import { expect, fn, userEvent, within } from 'storybook/test';

import { CreateProjectDialogComponent } from '#/projects/create-project-dialog';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	// oxlint-disable-next-line typescript/strict-void-return -- Storybook binds the spies as output handlers
	args: { dismissed: fn(), submitted: fn() },
	component: CreateProjectDialogComponent,
	title: 'Projects/Create project dialog',
});

export const Validation = meta.story({
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.type(dialog.getByLabelText(t('projects.dialog.nameLabel')), '   ');
		await userEvent.click(dialog.getByRole('button', { name: t('projects.dialog.action') }));
		await expect(dialog.getByText(t('projects.dialog.nameError'))).toBeVisible();
		await expect(dialog.getByLabelText(t('projects.dialog.nameLabel'))).toHaveFocus();
		await expect(args.submitted).not.toHaveBeenCalled();
	},
});

export const Submit = meta.story({
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.type(
			dialog.getByLabelText(t('projects.dialog.nameLabel')),
			'  Treppenhaus {Enter}',
		);
		await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({ name: 'Treppenhaus' });
	},
});

export const WithProblem = meta.story({
	// The dialog shows the text it is given; the page translates the refusal.
	args: { problem: 'The text the page gives it.' },
	async play({ canvas }) {
		await expect(await canvas.findByRole('alert')).toHaveTextContent('The text the page gives it.');
	},
});
