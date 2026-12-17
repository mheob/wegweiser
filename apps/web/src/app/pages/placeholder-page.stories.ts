import { ActivatedRoute } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect } from 'storybook/test';

import { PlaceholderPage } from '#/pages/placeholder-page';
import preview from '#storybook/preview';

const meta = preview.meta({
	component: PlaceholderPage,
	decorators: [
		applicationConfig({
			providers: [
				{ provide: ActivatedRoute, useValue: { snapshot: { data: { heading: 'Personen' } } } },
			],
		}),
	],
	title: 'Pages/Placeholder page',
});

export const Placeholder = meta.story({
	async play({ canvas }) {
		await expect(canvas.getByRole('heading', { name: 'Personen' })).toBeVisible();
		await expect(canvas.getByText('Diese Seite wird gerade aufgebaut.')).toBeVisible();
	},
});
