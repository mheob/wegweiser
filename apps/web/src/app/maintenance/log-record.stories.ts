import { applicationConfig } from '@storybook/angular-vite';
import { registerMaintenanceTexts } from '@wegweiser/shared';
import { expect } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideAttachments } from '#/files/testing/fake-attachments-api';
import { LogRecordComponent } from '#/maintenance/log-record';
import { exampleDate, exampleLogged } from '#/maintenance/testing/example-maintenance';
import { exampleAttachment } from '#/tasks/testing/example-task';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const ENTRY = exampleLogged();
const [, DONE, DROPPED] = ENTRY.dates;

const meta = preview.meta({
	args: { date: DONE, entry: ENTRY, reopenable: true },
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: LogRecordComponent,
	decorators: [
		applicationConfig({ providers: [provideAttachments({}), provideFakeSession(BOARD_ME)] }),
	],
	title: 'Maintenance/Log record',
});

export const Done = meta.story({
	args: { date: { ...exampleDate(3), ...DONE, files: [exampleAttachment('a1', 'Bericht.pdf')] } },
	async play({ canvas }) {
		await expect(canvas.getByText(t('maintenance.status.hvDone'))).toBeVisible();
		await expect(
			canvas.getByRole('button', { name: t('maintenance.record.reopen') }),
		).toBeVisible();
	},
});

export const Dropped = meta.story({
	args: { date: DROPPED, reopenable: false },
	async play({ canvas }) {
		await expect(canvas.getByText(t('maintenance.status.dropped'))).toBeVisible();
		await expect(canvas.queryByRole('button')).toBeNull();
	},
});
