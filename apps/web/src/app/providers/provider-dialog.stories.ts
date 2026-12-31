/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import { ProviderDialogComponent } from '#/providers/provider-dialog';
import { EXAMPLE_PROVIDER, EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** The smallest height of a control (`docs/agents/ui.md`, the token `--touch-min`). */
const MIN_TARGET_PX = 44;
const NARROW = { viewport: { isRotated: false, value: 'mobile1' } };

const meta = preview.meta({
	args: {
		// oxlint-disable-next-line typescript/strict-void-return -- Storybook binds the spies as output handlers
		dismissed: fn(),
		known: EXAMPLE_PROVIDERS,
		// oxlint-disable-next-line typescript/strict-void-return -- as above
		latestWanted: fn(),
		provider: null,
		// oxlint-disable-next-line typescript/strict-void-return -- as above
		submitted: fn(),
	},
	component: ProviderDialogComponent,
	decorators: [applicationConfig({ providers: [provideRouter([])] })],
	title: 'Providers/Provider dialog',
});

export const Create = meta.story({
	async play({ args, canvas }) {
		const dialog = within(
			await canvas.findByRole('dialog', { name: t('providers.form.createTitle') }),
		);
		const company = dialog.getByRole('textbox', { name: t('providers.form.company') });
		await expect(company).toHaveFocus();
		await userEvent.type(company, '  Beispiel Sanitär ');
		await userEvent.type(
			dialog.getByRole('textbox', { name: t('providers.form.phone') }),
			'+49 (0) 800 / 555-01',
		);
		await userEvent.type(
			dialog.getByRole('textbox', { name: t('providers.form.address') }),
			'Musterweg 3{Enter}12345 Musterstadt',
		);
		const trades = dialog.getByRole('combobox', { name: t('providers.form.trades') });
		// Enter adds the trade and does not send the form.
		await userEvent.type(trades, 'HEIZUNG{Enter}Lüftung');
		await userEvent.click(dialog.getByRole('button', { name: t('providers.form.create') }));
		await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
			address: 'Musterweg 3\n12345 Musterstadt',
			company: 'Beispiel Sanitär',
			contacts: [],
			email: null,
			note: null,
			phone: '+49 (0) 800 / 555-01',
			trades: ['Heizung', 'Lüftung'],
		});
	},
});

export const Edit = meta.story({
	args: { provider: EXAMPLE_PROVIDER },
	async play({ args, canvas }) {
		const dialog = within(
			await canvas.findByRole('dialog', { name: t('providers.form.editTitle') }),
		);
		await expect(dialog.getByRole('textbox', { name: t('providers.form.company') })).toHaveValue(
			EXAMPLE_PROVIDER.company,
		);
		// Nothing changed, so nothing is asked.
		await userEvent.click(dialog.getByRole('button', { name: t('providers.form.cancel') }));
		await waitFor(async () => expect(args.dismissed).toHaveBeenCalledOnce());
	},
});

export const KnownCompany = meta.story({
	async play({ canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		const company = dialog.getByRole('textbox', { name: t('providers.form.company') });
		await userEvent.type(company, 'MÜLLER WÄRME GmbH');
		await expect(dialog.getByText(t('providers.form.known'))).toBeVisible();
		const link = dialog.getByRole('link', {
			name: t('providers.form.openKnown', { company: EXAMPLE_PROVIDER.company }),
		});
		await expect(link).toHaveAttribute(
			'href',
			expect.stringContaining(`/dienstleister/${EXAMPLE_PROVIDER.id}`),
		);
		await expect(link).toHaveAttribute('target', '_blank');

		await userEvent.clear(company);
		await userEvent.type(company, 'Straßenglanz Reinigung');
		await expect(dialog.getByText(t('providers.form.knownArchived'))).toBeVisible();
	},
});

export const Errors = meta.story({
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.type(dialog.getByRole('textbox', { name: t('providers.form.email') }), 'info@');
		await userEvent.click(dialog.getByRole('button', { name: t('providers.form.contactAdd') }));
		await userEvent.click(dialog.getByRole('button', { name: t('providers.form.create') }));
		const company = dialog.getByRole('textbox', { name: t('providers.form.company') });
		await waitFor(async () => expect(company).toHaveFocus());
		await expect(company).toHaveAccessibleDescription(t('providers.form.companyError'));
		await expect(dialog.getByText(t('providers.form.emailError'))).toBeInTheDocument();
		await expect(dialog.getByText(t('providers.form.contactNameError'))).toBeInTheDocument();
		await expect(args.submitted).not.toHaveBeenCalled();
	},
});

/** A dialog above the dialog: the focus goes there and comes back to where it was. */
export const AsksBeforeDiscarding = meta.story({
	args: { provider: EXAMPLE_PROVIDER },
	async play({ canvas }) {
		const form = within(await canvas.findByRole('dialog'));
		const note = form.getByRole('textbox', { name: t('providers.form.note') });
		await userEvent.type(note, ', bitte vorher anrufen');
		await userEvent.keyboard('{Escape}');

		const keep = await canvas.findByRole('button', { name: t('providers.form.keep') });
		await waitFor(async () => expect(keep).toHaveFocus());
		await userEvent.click(keep);
		await waitFor(async () => expect(keep).not.toBeInTheDocument());
		await expect(note).toHaveFocus();
		await expect(note).toHaveValue('Wartung im Herbst, bitte vorher anrufen');
	},
});

export const Discards = meta.story({
	args: { provider: EXAMPLE_PROVIDER },
	async play({ args, canvas }) {
		const form = within(await canvas.findByRole('dialog'));
		await userEvent.type(form.getByRole('textbox', { name: t('providers.form.note') }), '!');
		await userEvent.click(form.getByRole('button', { name: t('providers.form.cancel') }));
		await expect(args.dismissed).not.toHaveBeenCalled();
		await userEvent.click(
			await canvas.findByRole('button', { name: t('providers.form.discardAction') }),
		);
		await waitFor(async () => expect(args.dismissed).toHaveBeenCalledOnce());
	},
});

/** Someone else saved in the meantime: the values stay until the person wants the other state. */
export const Conflict = meta.story({
	args: { problem: 'provider_changed', provider: EXAMPLE_PROVIDER },
	async play({ args, canvas }) {
		const form = within(await canvas.findByRole('dialog'));
		await expect(form.getByRole('alert')).toHaveTextContent(t('providers.form.changed'));
		await userEvent.type(form.getByRole('textbox', { name: t('providers.form.note') }), ' 2027');
		const latest = form.getByRole('button', { name: t('providers.form.latest') });
		await userEvent.click(latest);
		const question = await canvas.findByRole('dialog', { name: t('providers.form.latestTitle') });
		await expect(args.latestWanted).not.toHaveBeenCalled();
		await userEvent.click(
			within(question).getByRole('button', { name: t('providers.form.latest') }),
		);
		await waitFor(async () => expect(args.latestWanted).toHaveBeenCalledOnce());
		await expect(form.getByRole('textbox', { name: t('providers.form.note') })).toHaveValue(
			'Wartung im Herbst 2027',
		);
	},
});

/** While it is sent, the form can be read but not changed: nothing typed gets lost. */
export const Saving = meta.story({
	args: { busy: true, provider: EXAMPLE_PROVIDER },
	async play({ canvas }) {
		const form = within(await canvas.findByRole('dialog'));
		const trades = form.getByRole('combobox', { name: t('providers.form.trades') });
		await userEvent.type(trades, 'Aufzug,{Enter}');
		await expect(trades).toHaveValue('');
		await expect(trades).toHaveFocus();
		await expect(form.getByRole('button', { name: t('providers.form.save') })).toHaveAttribute(
			'aria-disabled',
			'true',
		);
		// No field looks as if it could be edited: that one has the ground of the dialog.
		const ground = getComputedStyle(await canvas.findByRole('dialog')).backgroundColor;
		const fields = [...form.getAllByRole('textbox'), trades];
		const editable = fields.filter((field) => getComputedStyle(field).backgroundColor === ground);
		await expect(editable).toHaveLength(0);
	},
});

export const NotAllowedAnyMore = meta.story({
	args: { problem: 'forbidden', provider: EXAMPLE_PROVIDER },
	async play({ canvas }) {
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('providers.form.forbidden'));
		await expect(canvas.queryByRole('button', { name: t('providers.form.latest') })).toBeNull();
	},
});

/** A phone with large text: the fields scroll, the two buttons stay, and nothing is cut off. */
export const Narrow = meta.story({
	args: {
		provider: {
			...EXAMPLE_PROVIDER,
			trades: ['Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme', 'Heizung'],
		},
	},
	beforeEach() {
		document.documentElement.dataset['textsize'] = 'large';
		return () => {
			delete document.documentElement.dataset['textsize'];
		};
	},
	globals: NARROW,
	async play({ canvas }) {
		const element = await canvas.findByRole('dialog');
		const dialog = within(element);
		const body = element.querySelector('.provider-form__body');
		await expect(body?.scrollWidth).toBeLessThanOrEqual(body?.clientWidth ?? 0);
		await expect(body?.scrollHeight).toBeGreaterThan(body?.clientHeight ?? 0);

		const save = dialog.getByRole('button', { name: t('providers.form.save') });
		// Also with the focus on the last field.
		dialog.getByRole('button', { name: t('providers.form.contactAdd') }).focus();
		await expect(save.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
		const heights = [...element.querySelectorAll('a, button, input, textarea')].map(
			(control) => control.getBoundingClientRect().height,
		);
		await expect(Math.min(...heights)).toBeGreaterThanOrEqual(MIN_TARGET_PX);
	},
});
