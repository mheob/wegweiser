import { componentWrapperDecorator } from '@storybook/angular-vite';
import { expect } from 'storybook/test';

import preview from '../../../.storybook/preview';
import { WEG_IDENTITY } from '../weg-identity';
import { WegLogoComponent } from './weg-logo';

/** The smallest width of the WEG logo (`docs/agents/ui.md`). */
const MIN_WIDTH_PX = 240;

const meta = preview.meta({ component: WegLogoComponent, title: 'UI/WEG logo' });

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
		const visible = canvas.getAllByRole('img', { name: WEG_IDENTITY.logoAlt });
		await expect(visible).toHaveLength(1);
		await expect(visible[0]?.getAttribute('src')).toMatch(new RegExp(`${file}$`, 'u'));
		await expect(visible[0]?.getBoundingClientRect().width).toBeGreaterThanOrEqual(MIN_WIDTH_PX);
	},
});
