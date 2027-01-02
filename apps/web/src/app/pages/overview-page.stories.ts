/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import type { MyTask, ProjectListResponse } from '@wegweiser/shared';
import { expect, waitFor, within } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideMaintenance } from '#/maintenance/testing/fake-maintenance-api';
import { OverviewPage } from '#/pages/overview-page';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { EXAMPLE_MY_TASKS, exampleMyTask, MY_TASKS } from '#/tasks/testing/example-my-tasks';
import { provideMyTasks } from '#/tasks/testing/fake-my-tasks-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const LONG = 'Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme';

/**
 * @param options - What the cards find.
 * @param options.projects - The projects.
 * @param options.state - Lists that are still on their way, or that could not be loaded.
 * @param options.tasks - The tasks.
 * @returns The decorator with the providers of the page.
 */
function setup({
	projects,
	state,
	tasks,
}: {
	readonly projects?: ProjectListResponse;
	readonly state?: 'error' | 'loading';
	readonly tasks?: readonly MyTask[];
} = {}): ReturnType<typeof applicationConfig> {
	return applicationConfig({
		providers: [
			provideProjects(projects, state === undefined ? {} : { list: state }),
			provideMyTasks(tasks, state),
			provideMaintenance(state === undefined ? undefined : [], state === 'error' ? 0 : state),
			provideFakeSession(BOARD_ME),
			provideRouter([]),
		],
	});
}

const meta = preview.meta({ component: OverviewPage, title: 'Pages/Overview' });

export const Overview = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: t('pages.overview.heading') }),
		).toBeVisible();
		await expect(
			canvas.getByText(t('pages.overview.greeting', { firstName: 'Erika' }), { exact: true }),
		).toBeVisible();
		const tasks = canvas.getByRole('list', { name: t('tasks.mine.next') });
		await expect(within(tasks).getAllByRole('listitem')).toHaveLength(5);
		const projects = canvas.getByRole('list', { name: t('projects.heading') });
		await expect(within(projects).getAllByRole('listitem')).toHaveLength(2);
		await expect(await canvas.findByRole('list', { name: t('maintenance.heading') })).toBeVisible();
		const title = t('tasks.mine.next');
		await expect(
			canvas.getByRole('link', { name: t('pages.overview.showAllOf', { title }) }),
		).toHaveAttribute('href', expect.stringMatching(/\/meine-aufgaben$/u));
	},
});

export const Empty = meta.story({
	decorators: [setup({ projects: { projects: [] }, tasks: [] })],
	async play({ canvas }) {
		await expect(canvas.getByText(t('tasks.mine.empty'))).toBeVisible();
		await expect(canvas.getByText(t('projects.card.empty'))).toBeVisible();
	},
});

export const Loading = meta.story({
	decorators: [setup({ state: 'loading' })],
	async play({ canvas }) {
		await expect(canvas.getByText(t('tasks.mine.loading'))).toBeVisible();
		await expect(canvas.getByText(t('projects.loading'))).toBeVisible();
	},
});

export const Failed = meta.story({
	decorators: [setup({ state: 'error' })],
	async play({ canvas }) {
		await waitFor(async () => expect(canvas.getAllByRole('alert')).toHaveLength(3));
		await expect(canvas.getAllByRole('button', { name: t('projects.page.retry') })).toHaveLength(3);
	},
});

export const LongNamesNarrow = meta.story({
	decorators: [
		setup({
			projects: {
				projects: [
					{ archived: false, id: MY_TASKS.keys, level: 'read', name: LONG, openTasks: 12 },
				],
			},
			tasks: [
				exampleMyTask(MY_TASKS.paint, LONG, { parentName: LONG, projectName: LONG }),
				...EXAMPLE_MY_TASKS,
			],
		}),
	],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		await expect(canvas.getAllByRole('link', { name: LONG })).toHaveLength(2);
		const { clientWidth, scrollWidth } = document.documentElement;
		await expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
	},
});
