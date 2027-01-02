import { applicationConfig } from '@storybook/angular-vite';
import { registerMaintenanceTexts } from '@wegweiser/shared';
import { expect, userEvent, waitFor } from 'storybook/test';

import { EntryDialogComponent } from '#/maintenance/entry-dialog';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	args: { heading: 'Termin verschieben', submitLabel: 'Speichern' },
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: EntryDialogComponent,
	decorators: [applicationConfig({ providers: [] })],
	title: 'Maintenance/Entry dialog',
});

/** Escape asks before something typed is lost. */
export const Changed = meta.story({
	args: { changed: true },
	async play({ canvas }) {
		canvas.getByRole('button', { name: t('maintenance.dialog.cancel') }).focus();
		await userEvent.keyboard('{Escape}');
		await waitFor(async () =>
			expect(canvas.getByText(t('maintenance.dialog.discardText'))).toBeVisible(),
		);
	},
});
