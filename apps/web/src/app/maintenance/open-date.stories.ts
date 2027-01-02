import { applicationConfig } from '@storybook/angular-vite';
import { registerMaintenanceTexts } from '@wegweiser/shared';
import { expect, fn, userEvent } from 'storybook/test';

import { OpenDateComponent } from '#/maintenance/open-date';
import { exampleLogged } from '#/maintenance/testing/example-maintenance';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const ENTRY = exampleLogged();
const [OPEN] = ENTRY.dates;
const announce = fn<(on: string | null) => void>();

const meta = preview.meta({
	args: { announce, date: OPEN, entry: ENTRY },
	beforeEach() {
		registerMaintenanceTexts();
		announce.mockClear();
	},
	component: OpenDateComponent,
	decorators: [applicationConfig({ providers: [] })],
	title: 'Maintenance/Open date',
});

/** The space key ticks the announcement; the tick shows only what is stored. */
export const Announcing = meta.story({
	async play({ canvas }) {
		const tick = canvas.getByRole('checkbox', { name: t('maintenance.open.announced') });
		tick.focus();
		await userEvent.keyboard(' ');
		await expect(announce).toHaveBeenCalledOnce();
		await expect(tick).not.toBeChecked();
	},
});
