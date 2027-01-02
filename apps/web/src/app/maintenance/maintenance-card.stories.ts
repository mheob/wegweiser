/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import {
	addDays,
	type ListedMaintenance,
	registerMaintenanceTexts,
	weekStartOf,
} from '@wegweiser/shared';
import { expect, within } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { MaintenanceCardComponent } from '#/maintenance/maintenance-card';
import { exampleEntry, exampleMaintenance } from '#/maintenance/testing/example-maintenance';
import { provideMaintenance } from '#/maintenance/testing/fake-maintenance-api';
import { todayInBerlin } from '#/tasks/due-date';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** Far enough back that the first weeks are missing on any day. */
const DAYS_BACK = 100;
const TODAY = todayInBerlin(new Date());
const FROM = weekStartOf(addDays(TODAY, -DAYS_BACK));
const WEEKLY = exampleEntry(8, {
	dates: [],
	interval: { count: 1, unit: 'week' },
	kind: 'own_check',
	name: 'Kontrolle Treppenhausfluruntergeschossbeleuchtungserneuerung',
	performer: 'house_staff',
	reportExpected: false,
	weekly: { marks: [], periods: [{ from: FROM, to: null }] },
});

/**
 * @param entries - The entries the card finds.
 * @param state - How the load stands; without it, the list is there.
 * @returns The application config.
 */
function setup(entries?: ListedMaintenance[], state?: number | 'loading'): ApplicationConfig {
	return {
		providers: [
			provideMaintenance(entries, state),
			provideFakeSession(BOARD_ME),
			provideRouter([]),
		],
	};
}

const ENTRIES = [...exampleMaintenance(), WEEKLY];

const meta = preview.meta({
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: MaintenanceCardComponent,
	decorators: [applicationConfig(setup(ENTRIES))],
	title: 'Maintenance/Start page card',
});

export const Filled = meta.story({
	async play({ canvas }) {
		const list = canvas.getByRole('list', { name: t('maintenance.heading') });
		await expect(within(list).getByText(t('maintenance.status.missing'))).toBeVisible();
		await expect(
			canvas.getByRole('link', { name: t('maintenance.card.moreLabel') }),
		).toHaveAttribute('href', expect.stringMatching(/\/wartung$/u));
	},
});

export const Empty = meta.story({
	decorators: [applicationConfig(setup([]))],
	async play({ canvas }) {
		await expect(canvas.getByText(t('maintenance.card.empty'))).toBeVisible();
		await expect(canvas.getByRole('link', { name: t('maintenance.card.moreLabel') })).toBeVisible();
	},
});

export const Loading = meta.story({
	decorators: [applicationConfig(setup([], 'loading'))],
	async play({ canvas }) {
		await expect(canvas.getByText(t('maintenance.loading'))).toBeVisible();
	},
});

export const Failed = meta.story({
	decorators: [applicationConfig(setup([], 0))],
	async play({ canvas }) {
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('maintenance.problem.load'));
		await expect(canvas.getByRole('button', { name: t('projects.page.retry') })).toBeVisible();
	},
});

export const Narrow = meta.story({
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		await expect(canvas.getByRole('link', { name: WEEKLY.name })).toBeVisible();
		const { clientWidth, scrollWidth } = document.documentElement;
		await expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
	},
});
