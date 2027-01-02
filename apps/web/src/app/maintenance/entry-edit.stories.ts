import { applicationConfig } from '@storybook/angular-vite';
import { registerMaintenanceTexts } from '@wegweiser/shared';
import { expect } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { EntryEditComponent } from '#/maintenance/entry-edit';
import { exampleDetail } from '#/maintenance/testing/example-maintenance';
import { provideMaintenanceEntry } from '#/maintenance/testing/fake-maintenance-api';
import { provideProviders } from '#/providers/testing/fake-providers-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const ENTRY = exampleDetail();

const meta = preview.meta({
	args: { entry: ENTRY },
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: EntryEditComponent,
	decorators: [
		applicationConfig({
			providers: [provideMaintenanceEntry(ENTRY), provideProviders(), provideFakeSession(BOARD_ME)],
		}),
	],
	title: 'Maintenance/Entry edit',
});

export const Filled = meta.story({
	async play({ canvas }) {
		await expect(
			await canvas.findByRole('dialog', { name: t('maintenance.form.editTitle') }),
		).toBeVisible();
	},
});
