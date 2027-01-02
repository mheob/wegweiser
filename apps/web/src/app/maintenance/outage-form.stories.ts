import { applicationConfig } from '@storybook/angular-vite';
import { registerMaintenanceTexts } from '@wegweiser/shared';
import { expect, userEvent } from 'storybook/test';

import { OutageFormComponent } from '#/maintenance/outage-form';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	args: { outage: null },
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: OutageFormComponent,
	decorators: [applicationConfig({ providers: [] })],
	title: 'Maintenance/Outage form',
});

export const New = meta.story({
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('maintenance.dialog.save') }));
		await expect(canvas.getByText(t('maintenance.dialog.dateError'))).toBeVisible();
	},
});

export const Stored = meta.story({
	args: {
		outage: { from: { date: '2030-04-14', time: '08:00' }, text: 'Aufzug 2', until: null },
	},
	async play({ canvas }) {
		await expect(
			canvas.getByRole('button', { name: t('maintenance.dialog.outageRemove') }),
		).toBeVisible();
	},
});
