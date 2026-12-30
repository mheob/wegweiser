import { applicationConfig } from '@storybook/angular-vite';
import { expect, within } from 'storybook/test';

import { SignOutDialog } from '#/auth/sign-out-dialog';
import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	component: SignOutDialog,
	decorators: [applicationConfig({ providers: [provideFakeSession(BOARD_ME)] })],
	title: 'Auth/Sign-out dialog',
});

export const Asking = meta.story({
	async play({ canvas }) {
		const dialog = await canvas.findByRole('dialog', { name: t('shell.signOutTitle') });
		await expect(dialog).toBeVisible();
		await expect(
			within(dialog).getByRole('button', { name: t('shell.signOutStay') }),
		).toHaveFocus();
	},
});
