/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent } from 'storybook/test';

import { LoadProblemComponent } from '#/projects/load-problem';
import { type FakeProjectsApi, provideProjects } from '#/projects/testing/fake-projects-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const holder: { fake: FakeProjectsApi | null } = { fake: null };

const meta = preview.meta({
	args: { returnTo: 'title', text: 'Offline' },
	component: LoadProblemComponent,
	decorators: [
		applicationConfig({
			providers: [
				provideProjects(undefined, {}, (fake) => {
					holder.fake = fake;
				}),
			],
		}),
	],
	title: 'Projects/Failed load',
});

export const TryAgain = meta.story({
	async play({ canvas }) {
		await expect(canvas.getByRole('alert')).toHaveTextContent('Offline');
		await userEvent.click(canvas.getByRole('button', { name: t('projects.page.retry') }));
		await expect(holder.fake?.reloads).toBe(1);
	},
});
