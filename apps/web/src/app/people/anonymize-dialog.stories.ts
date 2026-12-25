import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import { AnonymizeDialogComponent } from '#/people/anonymize-dialog';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	// oxlint-disable-next-line typescript/strict-void-return -- Storybook binds the spies as output handlers
	args: { confirmed: fn(), dismissed: fn(), name: 'Paula Probe' },
	component: AnonymizeDialogComponent,
	title: 'People/Anonymize dialog',
});

export const RequiresReason = meta.story({
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		await expect(
			dialog.getByRole('heading', { name: t('people.anonymize.title', { name: 'Paula Probe' }) }),
		).toBeVisible();
		await expect(dialog.getByText(t('people.anonymize.text'))).toBeVisible();

		const field = dialog.getByLabelText(t('people.anonymize.reasonLabel'));
		await userEvent.type(field, ' ab ');
		await userEvent.click(dialog.getByRole('button', { name: t('people.anonymize.confirm') }));
		await expect(dialog.getByText(t('people.anonymize.reasonError'))).toBeVisible();
		await expect(field).toHaveFocus();
		await expect(args.confirmed).not.toHaveBeenCalled();
	},
});

export const Submits = meta.story({
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		const field = dialog.getByLabelText(t('people.anonymize.reasonLabel'));
		await expect(field).toHaveAccessibleDescription(t('people.anonymize.reasonHint'));
		await userEvent.type(field, '  Löschantrag vom 03.02.2027 ');
		await userEvent.click(dialog.getByRole('button', { name: t('people.anonymize.confirm') }));
		await expect(args.confirmed).toHaveBeenCalledExactlyOnceWith('Löschantrag vom 03.02.2027');
	},
});

export const Cancel = meta.story({
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.click(dialog.getByRole('button', { name: t('people.cancel') }));
		await waitFor(async () => expect(args.dismissed).toHaveBeenCalledOnce());
		await expect(args.confirmed).not.toHaveBeenCalled();
	},
});

export const WithProblem = meta.story({
	// The dialog shows the text it is given; the page translates the refusal.
	args: { problem: 'The text the page gives it.' },
	async play({ canvas }) {
		await expect(await canvas.findByRole('alert')).toHaveTextContent('The text the page gives it.');
	},
});
