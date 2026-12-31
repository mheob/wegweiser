import { expect, fn, userEvent, waitFor } from 'storybook/test';

import { ContactFieldsComponent } from '#/providers/contact-fields';
import { draftOf } from '#/providers/provider-draft';
import { EXAMPLE_PROVIDER } from '#/providers/testing/example-providers';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const { contacts } = draftOf(EXAMPLE_PROVIDER);

const meta = preview.meta({
	// oxlint-disable-next-line typescript/strict-void-return -- Storybook binds the spy as an output handler
	args: { contacts, contactsChange: fn() },
	component: ContactFieldsComponent,
	title: 'Providers/Contact fields',
});

export const AddAndRemove = meta.story({
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('providers.form.contactAdd') }));
		const names = canvas.getAllByRole('textbox', { name: t('providers.form.contactName') });
		await expect(names).toHaveLength(2);
		await waitFor(async () => expect(names[1]).toHaveFocus());

		await userEvent.click(
			canvas.getByRole('button', {
				name: t('providers.form.contactRemoveName', { name: 'Özlem Beispiel' }),
			}),
		);
		await waitFor(async () => expect(names[1]).toHaveFocus());

		await userEvent.click(
			canvas.getByRole('button', {
				name: t('providers.form.contactRemoveNumber', { number: 1 }),
			}),
		);
		await waitFor(async () =>
			expect(canvas.getByRole('button', { name: t('providers.form.contactAdd') })).toHaveFocus(),
		);
	},
});

export const WithProblem = meta.story({
	args: {
		problems: new Map([[`contact-${contacts[0]?.key ?? 0}-email`, 'The text the form gives it.']]),
	},
	async play({ canvas }) {
		await expect(
			canvas.getByRole('textbox', { name: t('providers.form.email') }),
		).toHaveAccessibleDescription('The text the form gives it.');
	},
});
