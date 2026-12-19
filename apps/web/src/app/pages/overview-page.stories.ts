import { applicationConfig } from '@storybook/angular-vite';
import { expect } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { OverviewPage } from '#/pages/overview-page';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	component: OverviewPage,
	decorators: [applicationConfig({ providers: [provideFakeSession(BOARD_ME)] })],
	title: 'Pages/Overview',
});

export const Overview = meta.story({
	async play({ canvas }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: t('pages.overview.heading') }),
		).toBeVisible();
		await expect(
			canvas.getByText(t('pages.overview.greeting', { firstName: 'Erika' }), { exact: false }),
		).toBeVisible();
		await expect(canvas.getByText(t('pages.overview.text'), { exact: false })).toBeVisible();
	},
});
