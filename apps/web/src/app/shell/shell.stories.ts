import { inject, provideAppInitializer, signal } from '@angular/core';
import { provideRouter, Router, withHashLocation } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import preview from '../../../.storybook/preview';
import { AppVersion } from '../api/app-version';
import { routes } from '../app.routes';
import { Shell } from './shell';

const hashLocation = withHashLocation();

const meta = preview.meta({
	component: Shell,
	decorators: [
		applicationConfig({
			providers: [
				// The hash location (`hashLocation`) keeps the router away from the path of the Storybook iframe.
				provideRouter(routes, hashLocation),
				// The story does not bootstrap the app, so it starts the first navigation itself.
				provideAppInitializer(async () => inject(Router).navigateByUrl('/')),
				{ provide: AppVersion, useValue: { version: signal('abc1234') } },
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
		const nav = await canvas.findByRole('navigation', { name: 'Hauptnavigation' });
		await expect(nav).toBeVisible();

		await userEvent.tab();
		await expect(canvas.getByRole('link', { name: 'Zum Inhalt springen' })).toHaveFocus();

		const overview = within(nav).getByRole('link', { name: 'Übersicht' });
		await expect(within(nav).getByRole('link', { name: 'Einstellungen' })).toBeVisible();
		await waitFor(async () => expect(overview).toHaveAttribute('aria-current', 'page'));

		// The footer sits outside `main`, so it is the page's `contentinfo` landmark.
		const footer = canvas.getByRole('contentinfo');
		await expect(within(footer).getByText('Version abc1234')).toBeVisible();
	},
});
