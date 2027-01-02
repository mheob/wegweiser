/* oxlint-disable max-statements -- a play function walks through one flow */
/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { type ListedMaintenance, registerMaintenanceTexts, weekStartOf } from '@wegweiser/shared';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { MaintenancePage } from '#/maintenance/maintenance-page';
import { exampleEntry, exampleMaintenance } from '#/maintenance/testing/example-maintenance';
import { provideMaintenance } from '#/maintenance/testing/fake-maintenance-api';
import { provideProviders } from '#/providers/testing/fake-providers-api';
import { todayInBerlin } from '#/tasks/due-date';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** The smallest height of a control (`docs/agents/ui.md`, the token `--touch-min`). */
const MIN_TARGET_PX = 44;
const NARROW = { viewport: { isRotated: false, value: 'mobile1' } };

/**
 * @param entries - The entries the page shows.
 * @param state - How the load stands; without it, the list is there.
 * @returns The application config.
 */
function setup(entries?: ListedMaintenance[], state?: number | 'loading'): ApplicationConfig {
	return {
		providers: [
			provideMaintenance(entries, state),
			provideProviders(),
			provideFakeSession(BOARD_ME),
			provideRouter([]),
		],
	};
}

function statusOf(canvasElement: HTMLElement): HTMLElement | null {
	return canvasElement.querySelector('.maintenance-status');
}

const meta = preview.meta({
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: MaintenancePage,
	decorators: [applicationConfig(setup())],
	title: 'Maintenance/Maintenance page',
});

export const Filled = meta.story({
	async play({ canvas, canvasElement }) {
		const status = statusOf(canvasElement);
		await expect(status).toHaveTextContent(t('maintenance.count', { count: 4 }));
		const toDo = within(canvas.getByRole('list', { name: t('maintenance.toDo') }));
		await expect(toDo.getByText(t('maintenance.status.overdue'))).toBeVisible();
		await expect(toDo.getByText(t('maintenance.status.announce'))).toBeVisible();
		await expect(canvas.getByRole('list', { name: 'Aufzug 1' })).toBeVisible();

		await userEvent.click(canvas.getByRole('checkbox', { name: t('maintenance.filter.ended') }));
		await waitFor(async () =>
			expect(status).toHaveTextContent(t('maintenance.count', { count: 5 })),
		);
		await expect(canvas.getByText(t('maintenance.status.ended'))).toBeVisible();

		await userEvent.selectOptions(
			canvas.getByRole('combobox', { name: t('maintenance.filter.kind') }),
			'own_check',
		);
		await waitFor(async () =>
			expect(status).toHaveTextContent(t('maintenance.count', { count: 1 })),
		);
	},
});

const TODAY = todayInBerlin(new Date());
const WEEKLY = exampleEntry(8, {
	dates: [],
	interval: { count: 1, unit: 'week' },
	kind: 'own_check',
	name: 'Kontrolle Keller',
	performer: 'house_staff',
	reportExpected: false,
	weekly: {
		marks: [],
		periods: [{ from: weekStartOf(TODAY), to: null }],
	},
});

const WITH_WEEKLY = [...exampleMaintenance(), WEEKLY];

export const Weekly = meta.story({
	decorators: [applicationConfig(setup(WITH_WEEKLY))],
	async play({ canvas }) {
		const list = within(canvas.getByRole('list', { name: t('maintenance.weekly') }));
		await expect(list.getByRole('link', { name: WEEKLY.name })).toBeVisible();
		await expect(list.getByText(t('maintenance.weeks.summaryNone'))).toBeVisible();
	},
});

export const Creates = meta.story({
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('maintenance.create') }));
		const form = within(
			await canvas.findByRole('dialog', { name: t('maintenance.form.createTitle') }),
		);
		await userEvent.type(form.getByRole('textbox', { name: t('maintenance.form.name') }), 'Pumpe');
		await userEvent.type(
			form.getByRole('combobox', { name: t('maintenance.form.place') }),
			'Keller',
		);
		await userEvent.selectOptions(
			form.getByRole('combobox', { name: t('maintenance.form.performer') }),
			'board',
		);
		await userEvent.type(form.getByLabelText(t('maintenance.form.due')), '2027-05-01');
		await userEvent.click(form.getByRole('button', { name: t('maintenance.form.create') }));
		const banner = await canvas.findByText(t('maintenance.created', { name: 'Pumpe' }));
		await waitFor(async () => expect(banner.closest('[role="status"]')).toHaveFocus());
		await expect(canvas.queryByRole('dialog')).toBeNull();
	},
});

export const Empty = meta.story({
	decorators: [applicationConfig(setup([]))],
	async play({ canvas, canvasElement }) {
		await expect(statusOf(canvasElement)).toHaveTextContent(t('maintenance.empty'));
		await expect(canvas.queryByRole('combobox')).toBeNull();

		// The one button to add stands under the text. Closed again, the form gives it back the focus.
		const add = canvas.getByRole('button', { name: t('maintenance.create') });
		await userEvent.click(add);
		const form = within(await canvas.findByRole('dialog'));
		await userEvent.click(form.getByRole('button', { name: t('maintenance.form.cancel') }));
		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		await expect(add).toHaveFocus();
	},
});

export const NoMatch = meta.story({
	async play({ canvas, canvasElement }) {
		await userEvent.selectOptions(
			canvas.getByRole('combobox', { name: t('maintenance.filter.performer') }),
			'board',
		);
		await waitFor(async () =>
			expect(statusOf(canvasElement)).toHaveTextContent(t('maintenance.noMatch')),
		);
		await expect(canvas.queryByRole('heading', { name: t('maintenance.toDo') })).toBeNull();
	},
});

export const Loading = meta.story({
	decorators: [applicationConfig(setup([], 'loading'))],
	async play({ canvasElement }) {
		await expect(statusOf(canvasElement)).toHaveTextContent(t('maintenance.loading'));
	},
});

export const Failed = meta.story({
	decorators: [applicationConfig(setup([], 0))],
	async play({ canvas }) {
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('maintenance.problem.load'));
		await expect(canvas.queryByRole('list')).toBeNull();
	},
});

const LONG = exampleEntry(9, {
	name: 'Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme',
	place: 'Treppenhausfluruntergeschossbeleuchtungserneuerungsgesellschaft',
});
const WITH_LONG = [...exampleMaintenance(), LONG];

/** Long names without spaces wrap on a phone, and every control keeps its height. */
export const Narrow = meta.story({
	decorators: [applicationConfig(setup(WITH_LONG))],
	globals: NARROW,
	async play({ canvas, canvasElement }) {
		const [link] = canvas.getAllByRole('link', { name: /Treppenhaus/u });
		await expect(link).toBeVisible();
		// The layout settles a moment after the first paint.
		await waitFor(async () =>
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth),
		);
		const controls = [...canvasElement.querySelectorAll('a, select, label.wg-check, button')];
		const heights = controls.map((control) => control.getBoundingClientRect().height);
		await expect(Math.min(...heights)).toBeGreaterThanOrEqual(MIN_TARGET_PX);
	},
});
