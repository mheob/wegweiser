import { applicationConfig } from '@storybook/angular-vite';
import { registerMaintenanceTexts } from '@wegweiser/shared';
import { expect, userEvent } from 'storybook/test';

import { DateDialogComponent } from '#/maintenance/date-dialog';
import { exampleDate } from '#/maintenance/testing/example-maintenance';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	args: {
		date: exampleDate(1, { appointment: { date: '2030-05-14', time: '09:00' } }),
		mode: 'appointment',
	},
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: DateDialogComponent,
	decorators: [applicationConfig({ providers: [] })],
	title: 'Maintenance/Date dialog',
});

export const Appointment = meta.story({
	async play({ canvas }) {
		await expect(canvas.getByLabelText(t('maintenance.dialog.appointmentDay'))).toHaveValue(
			'2030-05-14',
		);
		await expect(
			canvas.getByRole('button', { name: t('maintenance.dialog.appointmentRemove') }),
		).toBeVisible();
	},
});

export const Resume = meta.story({
	args: { date: null, mode: 'resume' },
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('maintenance.dialog.save') }));
		await expect(canvas.getByText(t('maintenance.dialog.dateError'))).toBeVisible();
	},
});
