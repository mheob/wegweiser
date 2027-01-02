import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { registerMaintenanceTexts } from '@wegweiser/shared';
import { expect } from 'storybook/test';

import { EntryHeadComponent } from '#/maintenance/entry-head';
import { exampleDate, exampleDetail } from '#/maintenance/testing/example-maintenance';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	args: {
		entry: exampleDetail({
			announceDays: 7,
			dates: [exampleDate(1)],
			note: {
				content: [
					{ content: [{ text: 'Schlüssel beim Hauspersonal.', type: 'text' }], type: 'paragraph' },
				],
				type: 'doc',
			},
		}),
	},
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: EntryHeadComponent,
	decorators: [applicationConfig({ providers: [provideRouter([])] })],
	title: 'Maintenance/Entry head',
});

export const InUse = meta.story({
	async play({ canvas }) {
		await expect(canvas.getByRole('button', { name: t('maintenance.detail.end') })).toBeVisible();
		await expect(canvas.getByText('Schlüssel beim Hauspersonal.')).toBeVisible();
		await expect(
			canvas.getByRole('button', { name: t('help.hint.reportSeen.label') }),
		).toBeVisible();
	},
});

export const WithoutReport = meta.story({
	args: { entry: exampleDetail({ reportExpected: false }) },
	async play({ canvas }) {
		await expect(
			canvas.queryByRole('button', { name: t('help.hint.reportSeen.label') }),
		).toBeNull();
	},
});
