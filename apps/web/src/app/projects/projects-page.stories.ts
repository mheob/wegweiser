/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import type { MeResponse, ProjectListResponse } from '@wegweiser/shared';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { ProjectsPage } from '#/projects/projects-page';
import type { FakeProjectsApi, ProjectsAnswers } from '#/projects/testing/fake-projects-api';
import { EXAMPLE_PROJECTS, provideProjects } from '#/projects/testing/fake-projects-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const holder: { fake: FakeProjectsApi | null } = { fake: null };

/**
 * The providers of the page for a story.
 *
 * @param me - The signed-in person.
 * @param list - The projects the page shows.
 * @param answers - The answers of the changes.
 * @returns The application config.
 */
function setup(
	me: MeResponse = ADMIN_ME,
	list: ProjectListResponse = EXAMPLE_PROJECTS,
	answers: ProjectsAnswers = {},
): ApplicationConfig {
	const projects = provideProjects(list, answers, (fake) => {
		holder.fake = fake;
	});
	return { providers: [projects, provideFakeSession(me), provideRouter([])] };
}

const meta = preview.meta({
	component: ProjectsPage,
	title: 'Projects/Projects page',
});

export const List = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: t('projects.heading') }),
		).toBeVisible();
		await expect(canvasElement.querySelectorAll('.wg-btn--primary')).toHaveLength(1);
		const card = canvas.getByRole('link', { name: /Treppenhaus/u });
		await expect(card).toHaveTextContent(t('projects.openTasks', { count: 3 }));
		const archived = canvas.getByRole('link', { name: /Winterdienst/u });
		await expect(within(archived).getByText(t('projects.archived'))).toBeVisible();
		await expect(archived.querySelector('use')).toHaveAttribute('href', 'icons.svg#lock');
	},
});

export const WithoutCreatePermission = meta.story({
	decorators: [applicationConfig(setup(BOARD_ME))],
	async play({ canvas }) {
		await expect(canvas.queryByRole('button', { name: t('projects.create') })).toBeNull();
		// The sidebar has the entry on a wide screen.
		await expect(canvas.queryByRole('link', { name: t('shell.nav.providers') })).toBeNull();
	},
});

/** On a phone the tab bar has no room for the service providers: this page links to them. */
export const ProvidersLinkNarrow = meta.story({
	decorators: [applicationConfig(setup(BOARD_ME))],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		await expect(canvas.getByRole('link', { name: t('shell.nav.providers') })).toBeVisible();
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
	},
});

export const Loading = meta.story({
	decorators: [applicationConfig(setup(ADMIN_ME, EXAMPLE_PROJECTS, { list: 'loading' }))],
	async play({ canvas }) {
		await expect(canvas.getByText(t('projects.loading'))).toBeVisible();
		await expect(canvas.queryByRole('link')).toBeNull();
		await expect(canvas.queryByText(t('projects.empty.creator'))).toBeNull();
	},
});

export const LoadError = meta.story({
	decorators: [applicationConfig(setup(ADMIN_ME, EXAMPLE_PROJECTS, { list: 'error' }))],
	async play({ canvas }) {
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('projects.problem.other'));
		await expect(canvas.queryByRole('link')).toBeNull();
		await expect(canvas.queryByText(t('projects.loading'))).toBeNull();
	},
});

export const Empty = meta.story({
	decorators: [applicationConfig(setup(ADMIN_ME, { projects: [] }))],
	async play({ canvas }) {
		await expect(canvas.getByText(t('projects.empty.creator'))).toBeVisible();
	},
});

export const EmptyWithoutCreatePermission = meta.story({
	decorators: [applicationConfig(setup(BOARD_ME, { projects: [] }))],
	async play({ canvas }) {
		await expect(canvas.getByText(t('projects.empty.reader'))).toBeVisible();
	},
});

/** A very long name without spaces wraps on a phone with large text. */
export const LongNameNarrow = meta.story({
	beforeEach() {
		document.documentElement.dataset['textsize'] = 'large';
		return () => {
			delete document.documentElement.dataset['textsize'];
		};
	},
	decorators: [
		applicationConfig(
			setup(ADMIN_ME, {
				projects: [
					{
						archived: false,
						id: '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11',
						level: 'manage',
						name: 'Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme',
						openTasks: 120,
					},
				],
			}),
		),
	],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play() {
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
	},
});

export const Create = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas }) {
		const status = canvas.getByRole('status');
		await userEvent.click(canvas.getByRole('button', { name: t('projects.create') }));
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.type(dialog.getByLabelText(t('projects.dialog.nameLabel')), 'Dach');
		await userEvent.click(dialog.getByRole('button', { name: t('projects.dialog.action') }));
		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		await expect(holder.fake?.received).toEqual([{ name: 'Dach' }]);
		await waitFor(async () =>
			expect(status).toHaveTextContent(t('projects.created', { name: 'Dach' })),
		);
		await waitFor(async () => expect(status).toHaveFocus());
		await expect(canvas.getByRole('link', { name: /Dach/u })).toBeVisible();
	},
});

export const CreateRefused = meta.story({
	decorators: [
		applicationConfig(
			setup(ADMIN_ME, EXAMPLE_PROJECTS, { create: { error: 'forbidden', ok: false } }),
		),
	],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('projects.create') }));
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.type(dialog.getByLabelText(t('projects.dialog.nameLabel')), 'Dach');
		await userEvent.click(dialog.getByRole('button', { name: t('projects.dialog.action') }));
		const alert = await dialog.findByRole('alert');
		await expect(alert).toHaveTextContent(t('projects.problem.forbidden'));
		await waitFor(async () => expect(alert).toHaveFocus());
		// The dialog stays open with what was typed.
		await expect(dialog.getByLabelText(t('projects.dialog.nameLabel'))).toHaveValue('Dach');
	},
});
