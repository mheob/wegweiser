import { applicationConfig } from '@storybook/angular-vite';
import { registerMaintenanceTexts } from '@wegweiser/shared';
import { expect } from 'storybook/test';

import { MaintenanceStatusChipComponent } from '#/maintenance/maintenance-status-chip';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: MaintenanceStatusChipComponent,
	decorators: [applicationConfig({ providers: [] })],
	title: 'Maintenance/Status chip',
});

export const DoneByThePropertyManagement = meta.story({
	args: { status: 'hv_done' },
	async play({ canvas, canvasElement }) {
		await expect(canvas.getByText(t('maintenance.status.hvDone'))).toBeVisible();
		await expect(canvasElement.querySelector('use')).toHaveAttribute('href', 'icons.svg#check');
	},
});

export const ReportSeen = meta.story({
	args: { status: 'report_seen' },
	async play({ canvas, canvasElement }) {
		await expect(canvas.getByText(t('maintenance.status.reportSeen'))).toBeVisible();
		await expect(canvasElement.querySelector('use')).toHaveAttribute(
			'href',
			'icons.svg#shield-check',
		);
	},
});

export const Overdue = meta.story({
	args: { status: 'overdue' },
	async play({ canvas }) {
		await expect(canvas.getByText(t('maintenance.status.overdue'))).toBeVisible();
	},
});
