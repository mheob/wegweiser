import { applicationConfig } from '@storybook/angular-vite';
import { registerMaintenanceTexts } from '@wegweiser/shared';
import { expect, userEvent, waitFor } from 'storybook/test';

import { CloseDialogComponent } from '#/maintenance/close-dialog';
import { exampleDate, exampleDetail } from '#/maintenance/testing/example-maintenance';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const DATE = exampleDate(1, { due: '2026-03-31' });

const meta = preview.meta({
	args: {
		date: DATE,
		entry: exampleDetail({
			dates: [DATE],
			interval: { count: 3, unit: 'month' },
			rhythmStart: '2026-03-31',
		}),
		mode: 'done',
	},
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: CloseDialogComponent,
	decorators: [applicationConfig({ providers: [] })],
	title: 'Maintenance/Close dialog',
});

/** The suggestion for the next date follows the chosen day. */
export const Done = meta.story({
	async play({ canvas }) {
		const day = canvas.getByLabelText(t('maintenance.dialog.day'));
		const next = canvas.getByLabelText(t('maintenance.dialog.next'));
		await userEvent.clear(day);
		await userEvent.type(day, '2026-04-02');

		await waitFor(async () => expect(next).toHaveValue('2026-06-30'));
		await userEvent.click(canvas.getByRole('button', { name: t('maintenance.dialog.done') }));
		await expect(canvas.getByText(t('maintenance.dialog.resultError'))).toBeVisible();
	},
});

export const Dropped = meta.story({
	args: { mode: 'drop' },
	async play({ canvas }) {
		await expect(canvas.getByLabelText(t('maintenance.dialog.reason'))).toBeVisible();
	},
});

export const LongAgo = meta.story({
	args: { date: null, mode: 'past' },
	async play({ canvas }) {
		await userEvent.type(canvas.getByLabelText(t('maintenance.dialog.day')), '2010-05-01');
		await expect(await canvas.findByText(t('maintenance.dialog.old'))).toBeVisible();
	},
});

export const Refused = meta.story({
	args: { problem: 'maintenance.dialog.changed' },
	async play({ canvas }) {
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('maintenance.dialog.changed'));
	},
});
