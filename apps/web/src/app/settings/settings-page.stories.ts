import { provideAppInitializer, inject } from '@angular/core';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { SettingsPage } from '#/settings/settings-page';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { provideNotificationSettings } from '#/settings/testing/fake-notification-settings';
import { MemoryStorage } from '#/settings/testing/memory-storage';
import { ThemeApplier } from '#/settings/theme-applier';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** 320 x 568: the viewport of the Vitest addon resizes the page to it. */
const NARROW = { viewport: { isRotated: false, value: 'mobile1' } };

/** The smallest height of a control (`docs/agents/ui.md`, the token `--touch-min`). */
const MIN_TARGET_PX = 44;

const meta = preview.meta({
	component: SettingsPage,
	decorators: [
		applicationConfig({
			providers: [
				provideRouter([]),
				provideFakeSession(BOARD_ME),
				provideNotificationSettings(),
				{ provide: SETTINGS_STORAGE, useClass: MemoryStorage },
				// The story does not load `app.config.ts`, so it starts the applier itself.
				provideAppInitializer(() => {
					inject(ThemeApplier);
				}),
			],
		}),
	],
	title: 'Settings/Settings page',
});

export const SecurityLink = meta.story({
	async play({ canvas }) {
		// The only way to the security page: a full-size target.
		const security = canvas.getByRole('link', { name: t('settings.securityLink') });
		await expect(security.getBoundingClientRect().height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
		// The user card names the person on wide screens, so the page does not.
		await expect(
			canvas.getByText(t('settings.signedInAs', { name: BOARD_ME.name })),
		).not.toBeVisible();
	},
});

/** On a phone there is no user card: the page names the person and offers the sign-out. */
export const AccountOnNarrowScreen = meta.story({
	globals: NARROW,
	async play({ canvas }) {
		await expect(canvas.getByText(t('settings.signedInAs', { name: BOARD_ME.name }))).toBeVisible();
		await expect(canvas.getByRole('button', { name: t('shell.signOut') })).toBeVisible();
	},
});

export const Settings = meta.story({
	async play({ canvas }) {
		const root = document.documentElement;

		// The applier runs on the next change-detection tick, so every assertion waits for it.
		await userEvent.click(canvas.getByText(t('settings.theme.dark')));
		await waitFor(async () => expect(root.dataset['theme']).toBe('dark'));

		await userEvent.click(canvas.getByText(t('settings.textSize.large')));
		await waitFor(async () => expect(root.dataset['textsize']).toBe('large'));

		// Restore the defaults: the system theme and the normal text size.
		const systemTheme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
		await userEvent.click(canvas.getByText(t('settings.theme.system')));
		await waitFor(async () => expect(root.dataset['theme']).toBe(systemTheme));

		await userEvent.click(canvas.getByText(t('settings.textSize.normal')));
		await waitFor(async () => expect(root.dataset['textsize']).toBeUndefined());
	},
});
