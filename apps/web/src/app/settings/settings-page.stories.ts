import { provideAppInitializer, inject } from '@angular/core';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';

import { SettingsPage } from '#/settings/settings-page';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { ThemeApplier } from '#/settings/theme-applier';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** A storage that lives in memory, so the story leaves nothing in `localStorage`. */
class MemoryStorage implements Storage {
	[name: string]: unknown;
	private readonly items = new Map<string, string>();

	public get length(): number {
		return this.items.size;
	}

	public clear(): void {
		this.items.clear();
	}

	public getItem(key: string): string | null {
		return this.items.get(key) ?? null;
	}

	public key(index: number): string | null {
		return [...this.items.keys()][index] ?? null;
	}

	public removeItem(key: string): void {
		this.items.delete(key);
	}

	public setItem(key: string, value: string): void {
		this.items.set(key, value);
	}
}

/** The smallest height of a control (`docs/agents/ui.md`, the token `--touch-min`). */
const MIN_TARGET_PX = 44;

const meta = preview.meta({
	component: SettingsPage,
	decorators: [
		applicationConfig({
			providers: [
				provideRouter([]),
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
