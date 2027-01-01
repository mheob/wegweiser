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
import { subtasksProject } from '#/projects/testing/fields-project';
import { provideFilters } from '#/projects/testing/filters-set';
import { provideProviders } from '#/providers/testing/fake-providers-api';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { FIELDS } from '#/tasks/testing/example-fields';
import { provideTasks, type TaskCall } from '#/tasks/testing/fake-tasks-api';
import { memoryStorage } from '#/tasks/testing/memory-storage';
import type { TaskViewSettings } from '#/tasks/view-settings';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** The fake of the story that runs, for a play that lets a load fail. */
const latest: { projects: FakeProjectsApi | null } = { projects: null };

/**
 * The page with a project that changes as the server would change it.
 *
 * @param answers - How the project is loaded.
 * @param view - The view the person chose before.
 * @returns The decorator with the providers.
 */
function setup(
	answers: ProjectsAnswers = {},
	view?: TaskViewSettings['view'],
): ReturnType<typeof applicationConfig> {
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
			{
				provide: SETTINGS_STORAGE,
				useFactory: () => {
					const storage = memoryStorage();
					if (view !== undefined) {
						storage.setItem(`wg.taskView.${BOARD_ME.id}`, JSON.stringify({ view }));
					}
					return storage;
				},
			},
			provideProviders(),
		],
	});
}

const FILTERED = subtasksProject();
const inRoof = applicationConfig({
	providers: [provideFilters(FILTERED, { [FIELDS.text.id]: { kind: 'contains', text: 'Dach' } })],
});
/** @returns What the entry of that filter says. */
const roof = (): string =>
	t('tasks.filter.entry', {
		condition: t('tasks.filter.containsText', { text: 'Dach' }),
		field: FIELDS.text.name,
	});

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

/** A new filter with the keyboard: the focus goes from the form to the entry of the filter. */
export const Filtered = meta.story({
	decorators: [setup({ detail: FILTERED })],
	async play({ canvas }) {
		canvas.getByRole('button', { name: t('tasks.view.filter') }).focus();
		// The button of the columns lies between the two.
		await userEvent.keyboard('{Enter}{Tab}{Tab}');
		await expect(canvas.getByLabelText(t('tasks.filter.field'))).toHaveFocus();
		await userEvent.selectOptions(canvas.getByLabelText(t('tasks.filter.field')), FIELDS.text.id);
		await userEvent.click(canvas.getByLabelText(t('tasks.filter.contains')));
		await userEvent.keyboard('Dach{Enter}');
		await waitFor(async () => expect(canvas.getByRole('button', { name: roof() })).toHaveFocus());
		await expect(canvas.getByRole('link', { name: 'Leiter leihen' })).toBeVisible();
		await expect(canvas.queryByRole('link', { name: 'Angebot Gärtner einholen' })).toBeNull();
	},
});

/** The entry opens the form with what is set, and Escape closes it. */
export const FilterOpened = meta.story({
	decorators: [setup({ detail: FILTERED }), inRoof],
	async play({ canvas }) {
		canvas.getByRole('button', { name: roof() }).focus();
		await userEvent.keyboard('{Enter}');
		await waitFor(async () => expect(canvas.getByLabelText(t('tasks.filter.field'))).toHaveFocus());
		await expect(canvas.getByLabelText(t('tasks.filter.contains'))).toHaveValue('Dach');
		await userEvent.keyboard('{Escape}');
		await expect(canvas.getByRole('button', { name: t('tasks.view.filter') })).toHaveFocus();
	},
});

/** The last filter goes, and the focus goes to the button that sets a new one. */
export const FilterRemoved = meta.story({
	decorators: [
		setup({ detail: FILTERED }),
		applicationConfig({
			providers: [provideFilters(FILTERED, { [FIELDS.text.id]: { kind: 'empty' } })],
		}),
	],
	async play({ canvas }) {
		await expect(canvas.getAllByText(t('tasks.list.noMatch'))[0]).toBeVisible();
		canvas.getByRole('button', { name: t('tasks.filter.clear') }).focus();
		await userEvent.keyboard('{Enter}');
		await waitFor(async () =>
			expect(canvas.getByRole('button', { name: t('tasks.view.filter') })).toHaveFocus(),
		);
		await expect(canvas.getByRole('link', { name: 'Hecke schneiden' })).toBeVisible();
	},
});

export const FilteredBoard = meta.story({
	decorators: [setup({ detail: FILTERED }, 'board'), inRoof],
	async play({ canvas }) {
		await expect(
			await canvas.findByRole('link', { name: 'Überhang am Dach schneiden' }),
		).toBeVisible();
	},
});

export const FilteredNarrow = meta.story({
	decorators: [setup({ detail: FILTERED }), inRoof],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.view.filter') }));
		await expect(canvas.getByRole('link', { name: 'Leiter leihen' })).toBeVisible();
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
	},
});
