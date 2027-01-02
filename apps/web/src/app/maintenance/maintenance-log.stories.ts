import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { registerMaintenanceTexts } from '@wegweiser/shared';
import { expect } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideAttachments } from '#/files/testing/fake-attachments-api';
import { MaintenanceLogComponent } from '#/maintenance/maintenance-log';
import { exampleDetail, exampleLogged } from '#/maintenance/testing/example-maintenance';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	args: { entry: exampleLogged() },
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: MaintenanceLogComponent,
	decorators: [
		applicationConfig({
			providers: [provideAttachments({}), provideFakeSession(BOARD_ME), provideRouter([])],
		}),
	],
	title: 'Maintenance/Log',
});

export const Filled = meta.story({
	async play({ canvas }) {
		await expect(canvas.getAllByRole('article')).toHaveLength(3);
	},
});

export const Empty = meta.story({
	args: { entry: exampleDetail({ dates: [] }) },
	async play({ canvas }) {
		await expect(canvas.getByText(t('maintenance.log.empty'))).toBeVisible();
	},
});
