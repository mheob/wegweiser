/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { HttpStatusCode } from '@angular/common/http';
import { applicationConfig } from '@storybook/angular-vite';
import type { Provider } from '@wegweiser/shared';
import { expect } from 'storybook/test';

import { provideStubRouter } from '#/auth/testing/stub-router';
import { EXAMPLE_PROVIDER, EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';
import { provideProviders } from '#/providers/testing/fake-providers-api';
import { TaskFieldProviderComponent } from '#/tasks/task-field-provider';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/**
 * @param provider - What the server has of the company.
 * @param state - How the load stands; without it, the details are there.
 * @returns The decorator.
 */
function setup(
	provider: Provider = EXAMPLE_PROVIDER,
	state?: number | 'loading',
): ReturnType<typeof applicationConfig> {
	return applicationConfig({
		providers: [provideProviders(EXAMPLE_PROVIDERS, state, provider), provideStubRouter()],
	});
}

const meta = preview.meta({
	args: { company: EXAMPLE_PROVIDER.company, providerId: EXAMPLE_PROVIDER.id },
	component: TaskFieldProviderComponent,
	title: 'Tasks/Task field provider',
});

/**
 * @returns The accessible name of the way to the provider. Hidden text stands apart from the text
 *   before it, so there can be a blank before the colon.
 */
const pageLink = (): RegExp =>
	new RegExp(`^${t('tasks.fields.openProvider')} ?: ${EXAMPLE_PROVIDER.company}$`, 'u');

export const Reachable = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getByRole('link', { name: '+49 800 5550103' })).toHaveAttribute(
			'href',
			'tel:+498005550103',
		);
		await expect(canvas.getByRole('link', { name: 'info@example.org' })).toHaveAttribute(
			'href',
			'mailto:info@example.org',
		);
		await expect(canvas.getByRole('link', { name: pageLink() })).toBeVisible();
	},
});

/** A phone field with words has no link, and an address that is missing no line. */
export const WordsAsPhone = meta.story({
	decorators: [setup({ ...EXAMPLE_PROVIDER, email: null, phone: 'nur per E-Mail' })],
	async play({ canvas }) {
		await expect(canvas.getByText('nur per E-Mail')).toBeVisible();
		await expect(canvas.getAllByRole('link')).toHaveLength(1);
	},
});

export const Loading = meta.story({
	decorators: [setup(EXAMPLE_PROVIDER, 'loading')],
	async play({ canvas }) {
		await expect(canvas.getByRole('link', { name: pageLink() })).toBeVisible();
		await expect(canvas.getAllByRole('link')).toHaveLength(1);
	},
});

export const LoadFailed = meta.story({
	decorators: [setup(EXAMPLE_PROVIDER, HttpStatusCode.InternalServerError)],
	async play({ canvas }) {
		await expect(canvas.getByText(t('providers.problem.loadOne'))).toBeVisible();
		await expect(canvas.getByRole('link', { name: pageLink() })).toBeVisible();
	},
});
