import { expect } from 'storybook/test';

import preview from '../../../.storybook/preview';
import { IconComponent } from './icon';

const meta = preview.meta({ component: IconComponent, title: 'UI/Icon' });

export const Decorative = meta.story({
	args: { name: 'search' },
	async play({ canvasElement }) {
		await expect(canvasElement.querySelector('svg.wg-ic')).toHaveAttribute('aria-hidden', 'true');
	},
});

export const Labelled = meta.story({
	args: { label: 'Suchen', name: 'search' },
	async play({ canvas }) {
		await expect(canvas.getByRole('img', { name: 'Suchen' })).toBeInTheDocument();
	},
});
