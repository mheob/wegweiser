import { applicationConfig } from '@storybook/angular-vite';
import { registerMaintenanceTexts, weeksOfYear } from '@wegweiser/shared';
import { expect, fn, userEvent } from 'storybook/test';

import { DropWeeksDialogComponent } from '#/maintenance/drop-weeks-dialog';
import { exampleWeekly } from '#/maintenance/testing/example-maintenance';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const YEAR = 2026;
const FIRST = 12;
const WEEKS = weeksOfYear(YEAR).slice(FIRST, FIRST + 2);

const meta = preview.meta({
	args: {
		entry: exampleWeekly(YEAR),
		// oxlint-disable-next-line typescript/strict-void-return -- Storybook binds the spy as output handler
		submitted: fn(),
		weeks: WEEKS,
	},
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: DropWeeksDialogComponent,
	decorators: [applicationConfig({ providers: [] })],
	title: 'Maintenance/Drop weeks dialog',
});

/** A reason is needed. */
export const NeedsReason = meta.story({
	async play({ args, canvas }) {
		const drop = canvas.getByRole('button', { name: t('maintenance.weeks.drop') });
		await userEvent.click(drop);
		const reason = canvas.getByRole('textbox', { name: t('maintenance.weeks.dropReason') });
		await expect(reason).toHaveAccessibleDescription(
			t('maintenance.dialog.reasonError', { max: '500' }),
		);

		await userEvent.type(reason, 'Betriebsferien');
		await userEvent.click(drop);
		await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
			reason: 'Betriebsferien',
			weeks: WEEKS,
		});
	},
});

export const Conflict = meta.story({
	args: { problem: 'maintenance.weeks.closed', weeks: weeksOfYear(YEAR).slice(0, 1) },
	async play({ canvas }) {
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('maintenance.weeks.closed'));
		await expect(canvas.getByText(t('maintenance.weeks.taken'))).toBeVisible();
	},
});
