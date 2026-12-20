import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect } from 'storybook/test';

import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { HelpOverviewPage } from '#/help/help-overview-page';
import { provideFakeContact } from '#/help/testing/fake-contact';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const ADDRESS = 'beirat@example.org';

const meta = preview.meta({
	component: HelpOverviewPage,
	decorators: [
		applicationConfig({
			providers: [provideRouter([]), provideFakeContact(ADDRESS), provideFakeSession(BOARD_ME)],
		}),
	],
	title: 'Help/Overview',
});

export const MemberOverview = meta.story({
	async play({ canvas }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: t('help.overview.heading') }),
		).toBeVisible();
		await expect(
			canvas.getByRole('link', { name: t('help.guide.settingsLanguage.title') }),
		).toBeVisible();
		await expect(
			canvas.queryByRole('link', { name: t('help.guide.adminInvite.title') }),
		).not.toBeInTheDocument();
		await expect(
			await canvas.findByRole('link', { name: t('help.contact.link', { email: ADDRESS }) }),
		).toBeVisible();
	},
});

export const AdminOverview = meta.story({
	decorators: [
		applicationConfig({
			providers: [provideFakeSession(ADMIN_ME)],
		}),
	],
	async play({ canvas }) {
		await expect(
			canvas.getByRole('link', { name: t('help.guide.adminInvite.title') }),
		).toBeVisible();
	},
});

export const SignedOutOverview = meta.story({
	decorators: [applicationConfig({ providers: [provideFakeSession(null)] })],
	async play({ canvas }) {
		await expect(
			canvas.getByRole('link', { name: t('help.guide.signInPasskey.title') }),
		).toBeVisible();
		await expect(
			canvas.queryByRole('link', { name: t('help.guide.settingsLanguage.title') }),
		).not.toBeInTheDocument();
	},
});
