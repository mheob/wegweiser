import { inject, provideAppInitializer, signal } from '@angular/core';
import { provideRouter, Router, withHashLocation } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { AppVersion } from '#/api/app-version';
import { WegIdentity } from '#/api/weg-identity';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { OverviewPage } from '#/pages/overview-page';
import { SettingsPage } from '#/settings/settings-page';
import { Shell } from '#/shell/shell';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const hashLocation = withHashLocation();

/** Invented example values, because the repository is public. */
const EXAMPLE_IDENTITY = {
	address: 'Musterstraße 1, 12345 Musterstadt',
	contactEmail: 'beirat@example.org',
};

/** @returns The footer line of the example identity, in the language of the story. */
function footerLine(): string {
	return t('shell.footer', EXAMPLE_IDENTITY);
}

/** The pages inside the shell. The guards are not part of the story: the session is set per story. */
const pages = [
	{ component: OverviewPage, path: '' },
	{ component: SettingsPage, path: 'einstellungen' },
];

const meta = preview.meta({
	component: Shell,
	decorators: [
		applicationConfig({
			providers: [
				// The hash location (`hashLocation`) keeps the router away from the path of the Storybook iframe.
				provideRouter(pages, hashLocation),
				// The story does not bootstrap the app, so it starts the first navigation itself.
				provideAppInitializer(async () => inject(Router).navigateByUrl('/')),
				{ provide: AppVersion, useValue: { version: signal('abc1234') } },
				{ provide: WegIdentity, useValue: { identity: signal(EXAMPLE_IDENTITY) } },
				provideFakeSession(BOARD_ME),
			],
		}),
	],
	// The shell is the whole page: it needs no padding around it.
	parameters: { layout: 'fullscreen' },
	title: 'Shell/Shell',
});

export const Default = meta.story({
	async play({ canvas }) {
		// Routing and rendering are asynchronous (zoneless), so every assertion waits for them.
		const nav = await canvas.findByRole('navigation', { name: t('shell.navLabel') });
		await expect(nav).toBeVisible();

		await userEvent.tab();
		await expect(canvas.getByRole('link', { name: t('shell.skipLink') })).toHaveFocus();

		const overview = within(nav).getByRole('link', { name: t('shell.nav.overview') });
		await expect(within(nav).getByRole('link', { name: t('shell.nav.settings') })).toBeVisible();
		await waitFor(async () => expect(overview).toHaveAttribute('aria-current', 'page'));

		// The footer sits outside `main`, so it is the page's `contentinfo` landmark.
		const footer = canvas.getByRole('contentinfo');
		await expect(
			within(footer).getByText(t('shell.version', { version: 'abc1234' })),
		).toBeVisible();
	},
});

/** The identity has arrived: the address, the footer line and the logo show. */
export const IdentityLoaded = meta.story({
	async play({ canvas }) {
		const footer = await canvas.findByRole('contentinfo');
		await expect(within(footer).getByText(footerLine())).toBeVisible();
		await expect(
			within(footer).getAllByRole('img', {
				name: t('shell.logoAlt', { address: EXAMPLE_IDENTITY.address }),
			}),
		).toHaveLength(1);
	},
});

/** The identity has not arrived yet: the wordmark shows, the address, the footer line and the logo do not. */
export const IdentityLoading = meta.story({
	decorators: [
		applicationConfig({
			providers: [{ provide: WegIdentity, useValue: { identity: signal(null) } }],
		}),
	],
	async play({ canvas, canvasElement }) {
		const nav = await canvas.findByRole('navigation', { name: t('shell.navLabel') });
		await expect(within(nav).getByText('WEG')).toBeVisible();

		const footer = canvas.getByRole('contentinfo');
		await expect(within(footer).queryByText(footerLine())).toBeNull();
		await expect(canvasElement.querySelectorAll('img')).toHaveLength(0);
		await expect(within(nav).queryByText(EXAMPLE_IDENTITY.address)).toBeNull();
	},
});

/** An admin sees the page "Personen". */
export const AdminNavigation = meta.story({
	decorators: [applicationConfig({ providers: [provideFakeSession(ADMIN_ME)] })],
	async play({ canvas }) {
		const nav = await canvas.findByRole('navigation', { name: t('shell.navLabel') });
		await expect(within(nav).getByRole('link', { name: t('shell.nav.people') })).toBeVisible();
	},
});

/** A board member does not see "Personen", but sees their name and can sign out. */
export const BoardNavigation = meta.story({
	async play({ canvas }) {
		const nav = await canvas.findByRole('navigation', { name: t('shell.navLabel') });
		await expect(within(nav).queryByRole('link', { name: t('shell.nav.people') })).toBeNull();
		await expect(within(nav).getByText(BOARD_ME.name)).toBeVisible();
		await expect(canvas.getByRole('button', { name: t('shell.signOut') })).toBeVisible();
	},
});
