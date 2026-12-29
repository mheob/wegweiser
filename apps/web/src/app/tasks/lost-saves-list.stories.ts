import { applicationConfig } from '@storybook/angular-vite';
import { expect } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { type LostSave, LostSaves } from '#/tasks/lost-saves';
import { LostSavesComponent } from '#/tasks/lost-saves-list';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const ENTRY: LostSave = {
	account: BOARD_ME.id,
	code: 'forbidden',
	field: 'tasks.panel.name',
	name: 'Dachrinne reinigen',
	text: 'Rinne',
};

const meta = preview.meta({
	component: LostSavesComponent,
	decorators: [
		applicationConfig({
			providers: [
				provideFakeSession(BOARD_ME),
				{
					provide: LostSaves,
					useValue: {
						own: () => [ENTRY],
						removeSeen: (): void => undefined,
						see: (): void => undefined,
					},
				},
			],
		}),
	],
	title: 'Tasks/Lost changes',
});

export const Named = meta.story({
	async play({ canvas }) {
		await expect(canvas.getByRole('alert')).toHaveTextContent('Dachrinne reinigen');
		await expect(canvas.getByText(t('tasks.panel.typed', { text: 'Rinne' }))).toBeVisible();
	},
});

export const Unnamed = meta.story({
	args: { unnamed: true },
	async play({ canvas }) {
		await expect(canvas.getByRole('alert')).not.toHaveTextContent('Dachrinne reinigen');
		await expect(canvas.getByText(t('tasks.panel.typed', { text: 'Rinne' }))).toBeVisible();
	},
});
