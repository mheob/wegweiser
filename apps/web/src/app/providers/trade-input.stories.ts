import { MAX_TRADE } from '@wegweiser/shared';
import { expect, fn, userEvent, waitFor } from 'storybook/test';

import { TradeInputComponent } from '#/providers/trade-input';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const LONG = 'x'.repeat(MAX_TRADE + 1);

const meta = preview.meta({
	args: {
		inUse: ['Aufzug', 'Dach', 'Heizung', 'Winterdienst'],
		spellings: ['Aufzug', 'Dach', 'Heizung', 'Winterdienst'],
		text: '',
		// oxlint-disable-next-line typescript/strict-void-return -- Storybook binds the spy as an output handler
		textChange: fn(),
		trades: ['Heizung', 'Lüftung'],
		// oxlint-disable-next-line typescript/strict-void-return -- as above
		tradesChange: fn(),
	},
	component: TradeInputComponent,
	title: 'Providers/Trade input',
});

export const Add = meta.story({
	async play({ canvas, canvasElement }) {
		const field = canvas.getByRole('combobox', { name: t('providers.form.trades') });
		// What is chosen already is no suggestion.
		await expect(
			[...canvasElement.querySelectorAll('option')].map(({ value }) => value),
		).toStrictEqual(['Aufzug', 'Dach', 'Winterdienst']);

		await userEvent.type(field, 'WINTERDIENST{Enter}');
		await expect(canvas.getByText('Winterdienst')).toBeVisible();
		await expect(field).toHaveValue('');

		await userEvent.type(field, 'Aufzug,');
		await expect(canvas.getByText('Aufzug')).toBeVisible();

		await userEvent.type(field, 'HEIZUNG{Enter}');
		await expect(canvas.getByRole('status')).toHaveTextContent(
			t('providers.form.tradeTwice', { trade: 'HEIZUNG' }),
		);
		await expect(canvas.getAllByRole('listitem')).toHaveLength(4);
	},
});

/** The focus goes to the next trade, after the last one to the field. */
export const Remove = meta.story({
	async play({ canvas }) {
		await userEvent.click(
			canvas.getByRole('button', { name: t('providers.form.tradeRemove', { trade: 'Heizung' }) }),
		);
		const next = t('providers.form.tradeRemove', { trade: 'Lüftung' });
		await waitFor(async () => expect(canvas.getByRole('button', { name: next })).toHaveFocus());
		await userEvent.click(
			canvas.getByRole('button', { name: t('providers.form.tradeRemove', { trade: 'Lüftung' }) }),
		);
		await waitFor(async () => expect(canvas.getByRole('combobox')).toHaveFocus());
	},
});

export const TooLong = meta.story({
	args: { text: LONG, trades: [] },
	async play({ canvas }) {
		const field = canvas.getByRole('combobox');
		await userEvent.click(canvas.getByRole('button', { name: t('providers.form.tradeAddLabel') }));
		const problem = t('providers.form.tooLong', { max: String(MAX_TRADE) });
		await expect(field).toHaveAccessibleDescription(expect.stringContaining(problem));
		await expect(field).toHaveValue(LONG);
	},
});
