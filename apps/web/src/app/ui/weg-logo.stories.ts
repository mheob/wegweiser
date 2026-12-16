import { signal } from '@angular/core';
import { applicationConfig, componentWrapperDecorator } from '@storybook/angular-vite';
import { expect } from 'storybook/test';

import { WegIdentity } from '#/api/weg-identity';
import { WegLogoComponent } from '#/ui/weg-logo';
import preview from '#storybook/preview';

/** The smallest width of the WEG logo (`docs/agents/ui.md`). */
const MIN_WIDTH_PX = 240;

/** The widest width of the WEG logo in the app (`design/20-Logo-und-Wortmarke.md`: 240 to 420 px). */
const MAX_WIDTH_PX = 420;

/** An invented example, because the repository is public. */
const LOGO_ALT = 'Logo der WEG Musterstraße 1';

const meta = preview.meta({
	component: WegLogoComponent,
	decorators: [
		applicationConfig({
			providers: [
				{
					provide: WegIdentity,
					useValue: {
						identity: signal({
							address: 'Musterstraße 1, 12345 Musterstadt',
							contactEmail: 'beirat@example.org',
							logoAlt: LOGO_ALT,
						}),
					},
				},
			],
		}),
	],
	title: 'UI/WEG logo',
});

export const WegLogo = meta.story({
	// A container narrower than the minimum width: the logo must not shrink with it.
	decorators: [
		componentWrapperDecorator((story) => `<div style="inline-size: 8rem">${story}</div>`),
	],
	name: 'WEG logo',
	async play({ canvas, canvasElement }) {
		// The light logo in light mode, the dark one in dark mode.
		const theme = document.documentElement.dataset['theme'];
		await expect(['dark', 'light']).toContain(theme);
		const file = theme === 'dark' ? '-dunkel.svg' : '-hell.svg';

		await expect(canvasElement.querySelectorAll('img')).toHaveLength(2);
		// Only visible images have the role `img`; the logo of the other theme is hidden by CSS.
		const visible = canvas.getAllByRole('img', { name: LOGO_ALT });
		await expect(visible).toHaveLength(1);
		await expect(visible[0]?.getAttribute('src')).toMatch(new RegExp(`${file}$`, 'u'));
		await expect(visible[0]?.getBoundingClientRect().width).toBeGreaterThanOrEqual(MIN_WIDTH_PX);
	},
});

/** A wide container: the logo must stop growing at its maximum width, not fill its intrinsic 786 px. */
export const WegLogoWide = meta.story({
	decorators: [
		componentWrapperDecorator((story) => `<div style="inline-size: 60rem">${story}</div>`),
	],
	name: 'WEG logo in a wide container',
	async play({ canvas }) {
		const logo = canvas.getByRole('img', { name: LOGO_ALT });
		const { width } = logo.getBoundingClientRect();

		await expect(width).toBeGreaterThanOrEqual(MIN_WIDTH_PX);
		await expect(width).toBeLessThanOrEqual(MAX_WIDTH_PX);
	},
});

/** The alt text has not arrived yet: no logo shows, so none has an empty or placeholder alt. */
export const WegLogoLoading = meta.story({
	decorators: [
		applicationConfig({
			providers: [{ provide: WegIdentity, useValue: { identity: signal(null) } }],
		}),
	],
	name: 'WEG logo while loading',
	async play({ canvasElement }) {
		await expect(canvasElement.querySelectorAll('img')).toHaveLength(0);
	},
});
