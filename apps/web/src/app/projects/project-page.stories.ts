/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { of } from 'rxjs';
import { expect, userEvent, waitFor } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { ProjectPage } from '#/projects/project-page';
import { EXAMPLE_PROJECT, exampleListedTask, TASKS } from '#/projects/testing/example-project';
import {
	type FakeProjectsApi,
	type ProjectsAnswers,
	provideProjects,
} from '#/projects/testing/fake-projects-api';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { provideTasks, type TaskCall } from '#/tasks/testing/fake-tasks-api';
import { memoryStorage } from '#/tasks/testing/memory-storage';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** The fake of the story that runs, for a play that lets a load fail. */
const latest: { projects: FakeProjectsApi | null } = { projects: null };

/**
 * The page with a project that changes as the server would change it.
 *
 * @param answers - How the project is loaded.
 * @returns The decorator with the providers.
 */
function setup(answers: ProjectsAnswers = {}): ReturnType<typeof applicationConfig> {
	const holder: { projects: FakeProjectsApi | null } = { projects: null };
	const apply = (method: TaskCall['method'], args: readonly unknown[]): void => {
		holder.projects?.detail.update((project) => ({
			...project,
			tasks:
				method === 'create'
					? [...project.tasks, exampleListedTask(TASKS.lawn.replace('a', 'd'), 'Laub rechen')]
					: project.tasks.map((task) =>
							task.id === args[0] && method === 'complete'
								? { ...task, completedAt: '2027-01-05T10:00:00.000Z' }
								: task,
						),
		}));
	};
	return applicationConfig({
		providers: [
			provideProjects(undefined, answers, (fake) => {
				holder.projects = fake;
				latest.projects = fake;
			}),
			provideTasks({ apply }),
			provideFakeSession(BOARD_ME),
			provideRouter([]),
			{
				provide: ActivatedRoute,
				useValue: { paramMap: of(convertToParamMap({ id: EXAMPLE_PROJECT.id })) },
			},
			{ provide: SETTINGS_STORAGE, useFactory: memoryStorage },
		],
	});
}

const meta = preview.meta({
	component: ProjectPage,
	title: 'Projects/Project page',
});

export const Work = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: EXAMPLE_PROJECT.name }),
		).toBeVisible();
		await userEvent.click(
			canvas.getByRole('checkbox', {
				name: t('tasks.list.done', { name: 'Dachrinne reinigen' }),
			}),
		);
		await waitFor(async () =>
			expect(canvas.queryByRole('link', { name: 'Dachrinne reinigen' })).toBeNull(),
		);
		await waitFor(async () =>
			expect(
				canvas.getByRole('checkbox', {
					name: t('tasks.list.done', { name: 'Hecke schneiden' }),
				}),
			).toHaveFocus(),
		);
	},
});

export const AddAndShowDone = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		const [field] = canvas.getAllByLabelText(t('tasks.list.add'));
		await userEvent.type(field, 'Laub rechen{Enter}');
		await expect(await canvas.findByRole('link', { name: 'Laub rechen' })).toBeVisible();
		await expect(field).toHaveValue('');
		await expect(field).toHaveFocus();
		await userEvent.selectOptions(canvas.getByLabelText(t('tasks.view.show')), 'done');
		await expect(await canvas.findByRole('link', { name: 'Rasen mähen' })).toBeVisible();
	},
});

export const Archived = meta.story({
	decorators: [setup({ detail: { ...EXAMPLE_PROJECT, archived: true } })],
	async play({ canvas }) {
		await expect(canvas.getByText(t('projects.page.archived'))).toBeVisible();
		await expect(canvas.queryByLabelText(t('tasks.list.add'))).toBeNull();
	},
});

export const Loading = meta.story({
	decorators: [setup({ detail: 'loading' })],
	async play({ canvas }) {
		await expect(canvas.getByText(t('projects.page.loading'))).toBeVisible();
	},
});

export const Missing = meta.story({
	decorators: [setup({ detail: 'missing' })],
	async play({ canvas }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: t('pages.notFound.heading') }),
		).toBeVisible();
	},
});

export const Outdated = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		await canvas.findByRole('link', { name: 'Dachrinne reinigen' });
		latest.projects?.failure.set(0);
		const retry = await canvas.findByRole('button', { name: t('projects.page.retry') });
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('projects.page.outdated'));
		await expect(canvas.getByRole('link', { name: 'Dachrinne reinigen' })).toBeVisible();
		await userEvent.click(retry);
		await waitFor(async () => expect(canvas.queryByRole('alert')).toBeNull());
		await waitFor(async () => expect(canvas.getByRole('heading', { level: 1 })).toHaveFocus());
	},
});
