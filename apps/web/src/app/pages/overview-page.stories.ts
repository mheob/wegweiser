import { expect } from 'storybook/test';

import { OverviewPage } from '#/pages/overview-page';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({ component: OverviewPage, title: 'Pages/Overview' });

export const Overview = meta.story({
	async play({ canvas }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: t('pages.overview.heading') }),
		).toBeVisible();
		await expect(canvas.getByText(t('pages.overview.text'))).toBeVisible();
	},
});
