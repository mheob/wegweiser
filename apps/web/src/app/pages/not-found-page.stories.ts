import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect } from 'storybook/test';

import { NotFoundPage } from '#/pages/not-found-page';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	component: NotFoundPage,
	decorators: [applicationConfig({ providers: [provideRouter([])] })],
	title: 'Pages/Not found',
});

export const NotFound = meta.story({
	async play({ canvas }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: t('pages.notFound.heading') }),
		).toBeVisible();
		await expect(canvas.getByText(t('pages.notFound.text'))).toBeVisible();
		await expect(canvas.getByRole('link', { name: t('pages.notFound.toOverview') })).toBeVisible();
	},
});
