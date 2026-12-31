/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { HttpStatusCode } from '@angular/common/http';
import type { ApplicationConfig } from '@angular/core';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import type { ListedProvider } from '@wegweiser/shared';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { ProvidersPage } from '#/providers/providers-page';
import { EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';
import { provideProviders } from '#/providers/testing/fake-providers-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** The smallest height of a control (`docs/agents/ui.md`, the token `--touch-min`). */
const MIN_TARGET_PX = 44;
const NARROW = { viewport: { isRotated: false, value: 'mobile1' } };

/**
 * @param list - The providers the page shows.
 * @param state - How the load stands; without it, the list is there.
 * @returns The application config.
 */
function setup(list?: ListedProvider[], state?: number | 'loading'): ApplicationConfig {
	return {
		providers: [provideProviders(list, state), provideFakeSession(BOARD_ME), provideRouter([])],
	};
}

/**
 * @param canvasElement - The story.
 * @returns The live region with the number of providers.
 */
function statusOf(canvasElement: HTMLElement): HTMLElement | null {
	return canvasElement.querySelector('.providers-status');
}

const meta = preview.meta({
	component: ProvidersPage,
	decorators: [applicationConfig(setup())],
	title: 'Providers/Providers page',
});

export const Filled = meta.story({
	async play({ canvas, canvasElement }) {
		const status = statusOf(canvasElement);
		await expect(status).toHaveTextContent(t('providers.count', { count: 3 }));
		await expect(canvas.getByRole('link', { name: '+49 800 5550102' })).toHaveAttribute(
			'href',
			'tel:+498005550102',
		);

		await userEvent.click(canvas.getByRole('checkbox', { name: t('providers.filter.archived') }));
		const archived = await canvas.findByRole('row', { name: /Straßenglanz/u });
		await expect(within(archived).getByText(t('providers.archived'))).toBeVisible();
		await expect(archived.querySelector('use')).toHaveAttribute('href', 'icons.svg#lock');
		await expect(status).toHaveTextContent(t('providers.count', { count: 4 }));

		await userEvent.selectOptions(
			canvas.getByRole('combobox', { name: t('providers.filter.trade') }),
			'Winterdienst',
		);
		await waitFor(async () => expect(status).toHaveTextContent(t('providers.count', { count: 2 })));
	},
});

export const Empty = meta.story({
	decorators: [applicationConfig(setup([]))],
	async play({ canvas, canvasElement }) {
		await expect(statusOf(canvasElement)).toHaveTextContent(t('providers.empty'));
		await expect(canvas.queryByRole('searchbox')).toBeNull();

		// The one button to add stands under the text. Closed again, the form gives it back the focus.
		const add = canvas.getByRole('button', { name: t('providers.create') });
		await userEvent.click(add);
		const form = within(
			await canvas.findByRole('dialog', { name: t('providers.form.createTitle') }),
		);
		await userEvent.click(form.getByRole('button', { name: t('providers.form.cancel') }));
		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		await expect(add).toHaveFocus();
	},
});

export const NoMatch = meta.story({
	async play({ canvas, canvasElement }) {
		const field = canvas.getByRole('searchbox', { name: t('providers.filter.search') });
		await userEvent.type(field, 'Aufzug');
		await waitFor(async () =>
			expect(statusOf(canvasElement)).toHaveTextContent(t('providers.noMatch')),
		);
		await expect(canvas.queryByRole('table')).toBeNull();

		await userEvent.clear(field);
		await userEvent.type(field, 'Straßenglanz');
		await waitFor(async () =>
			expect(statusOf(canvasElement)).toHaveTextContent(t('providers.noMatchArchived')),
		);
	},
});

export const Loading = meta.story({
	decorators: [applicationConfig(setup([], 'loading'))],
	async play({ canvasElement }) {
		await expect(statusOf(canvasElement)).toHaveTextContent(t('providers.loading'));
	},
});

export const Failed = meta.story({
	decorators: [applicationConfig(setup([], 0))],
	async play({ canvas }) {
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('providers.problem.load'));
		await expect(canvas.queryByRole('table')).toBeNull();
	},
});

/** The person lost the role while the page was open. */
export const Forbidden = meta.story({
	decorators: [applicationConfig(setup([], HttpStatusCode.Forbidden))],
	async play({ canvas }) {
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('providers.problem.forbidden'));
	},
});

/** Long names without spaces wrap on a phone with large text, and every control keeps its height. */
export const Narrow = meta.story({
	beforeEach() {
		document.documentElement.dataset['textsize'] = 'large';
		return () => {
			delete document.documentElement.dataset['textsize'];
		};
	},
	decorators: [
		applicationConfig(
			setup([
				...EXAMPLE_PROVIDERS,
				{
					address: null,
					archivedAt: '2026-11-02T09:00:00.000Z',
					company: 'Treppenhausfluruntergeschossbeleuchtungserneuerungsgesellschaft',
					contacts: [],
					email: null,
					id: '11111111-0000-4000-8000-000000000005',
					note: null,
					openTasks: 0,
					phone: '+49 (0) 800 / 555-01 05, Durchwahl 1234567890',
					revision: 1,
					trades: ['Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme'],
				},
			]),
		),
	],
	globals: NARROW,
	async play({ canvas, canvasElement }) {
		await userEvent.click(canvas.getByRole('checkbox'));
		await canvas.findByRole('link', { name: /Treppenhaus/u });
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
		const number = canvasElement.querySelector('tbody .num');
		await expect(number).toHaveAttribute('data-label', t('providers.column.openTasks'));
		await expect(number).toHaveTextContent('0');
		const heights = [
			...canvasElement.querySelectorAll('a, input:not([type="checkbox"]), select, label.wg-check'),
		].map((control) => control.getBoundingClientRect().height);
		await expect(Math.min(...heights)).toBeGreaterThanOrEqual(MIN_TARGET_PX);
	},
});
