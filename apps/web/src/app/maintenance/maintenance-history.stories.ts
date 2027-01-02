import { applicationConfig } from '@storybook/angular-vite';
import { registerMaintenanceTexts } from '@wegweiser/shared';
import { expect } from 'storybook/test';

import { MaintenanceHistoryComponent } from '#/maintenance/maintenance-history';
import { exampleLogged } from '#/maintenance/testing/example-maintenance';
import preview from '#storybook/preview';

const meta = preview.meta({
	args: { events: exampleLogged().history },
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: MaintenanceHistoryComponent,
	decorators: [applicationConfig({ providers: [] })],
	title: 'Maintenance/History',
});

export const Filled = meta.story({
	async play({ canvas }) {
		await expect(canvas.getByRole('listitem')).toHaveTextContent('Erika Beispiel');
	},
});
