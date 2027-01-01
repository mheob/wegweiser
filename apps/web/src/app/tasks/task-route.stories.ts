/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import {
	provideHttpClient,
	type HttpInterceptorFn,
	HttpResponse,
	withInterceptors,
} from '@angular/common/http';
import type { EnvironmentProviders } from '@angular/core';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { API_PATHS, type ProjectDetail } from '@wegweiser/shared';
import { of, throwError } from 'rxjs';
import { expect } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { EXAMPLE_PROJECT, TASKS } from '#/projects/testing/example-project';
import { allColumnsChosen, LONG_TEXT } from '#/projects/testing/fields-project';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { TaskRoute } from '#/tasks/task-route';
import { exampleDetail } from '#/tasks/testing/example-task';
import { memoryStorage } from '#/tasks/testing/memory-storage';
import { found } from '#/tasks/testing/story-drag';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const PROJECT = `${API_PATHS.projects}/${EXAMPLE_PROJECT.id}`;

/**
 * @param project - The project behind the open task.
 * @returns The answers to what the page reads; anything else fails.
 */
function provideAnswers(project: ProjectDetail): EnvironmentProviders {
	const reads = new Map<string, unknown>([
		[API_PATHS.projects, { projects: [] }],
		[PROJECT, project],
		[`${PROJECT}/people`, { people: [] }],
		[`${API_PATHS.tasks}/${TASKS.gutter}`, exampleDetail()],
	]);
	const answer: HttpInterceptorFn = (request) =>
		reads.has(request.url)
			? of(new HttpResponse({ body: reads.get(request.url), status: 200 }))
			: throwError(() => new Error(request.url));
	return provideHttpClient(withInterceptors([answer]));
}

/** The address of the open task, as the router would hold it. */
const ADDRESS = {
	paramMap: convertToParamMap({ id: TASKS.gutter }),
	routeConfig: { path: 'aufgaben/:id' },
};

const route = {
	paramMap: of(convertToParamMap({})),
	snapshot: { firstChild: ADDRESS },
};

const setup = (
	project: ProjectDetail,
	storage: () => Storage = memoryStorage,
): ReturnType<typeof applicationConfig> =>
	applicationConfig({
		providers: [
			provideAnswers(project),
			provideRouter([]),
			{ provide: ActivatedRoute, useValue: route },
			provideFakeSession(BOARD_ME),
			{ provide: SETTINGS_STORAGE, useFactory: storage },
		],
	});

const meta = preview.meta({
	component: TaskRoute,
	title: 'Tasks/Task page',
});

export const BesideTheList = meta.story({
	decorators: [setup(EXAMPLE_PROJECT)],
	async play({ canvas }) {
		await expect(
			await canvas.findByRole('heading', { level: 1, name: EXAMPLE_PROJECT.name }),
		).toBeVisible();
		await expect(
			await canvas.findByRole('heading', { level: 2, name: 'Dachrinne reinigen' }),
		).toBeVisible();
	},
});

const FIELD_COUNT = 8;

/** Eight long fields; real ids, because the page checks what the server answers. */
const MANY_FIELDS: ProjectDetail = {
	...EXAMPLE_PROJECT,
	fields: Array.from({ length: FIELD_COUNT }, (_, index) => ({
		id: `cccccccc-0000-4000-8000-00000000000${String(index)}`,
		name: `${LONG_TEXT} ${String(index)}`,
		options: [],
		type: 'text',
	})),
};

/** Many fields beside an open task: the name stays readable and the page no wider. */
export const BesideManyFields = meta.story({
	decorators: [setup(MANY_FIELDS, () => allColumnsChosen(MANY_FIELDS))],
	async play({ canvas, canvasElement }) {
		const link = await canvas.findByRole('link', { name: 'Hecke schneiden' });
		await expect(link).toBeVisible();
		const list = found(canvasElement.querySelector('.task-route__list'));
		await expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
		// Stacked: the name has the line for itself.
		const row = found(link.closest('tr'));
		await expect(found(link.closest('th')).clientWidth).toBeGreaterThan(row.clientWidth / 2);
	},
});

export const AloneWhenNarrow = meta.story({
	decorators: [setup(EXAMPLE_PROJECT)],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		await expect(await canvas.findByLabelText(t('tasks.panel.name'))).toBeVisible();
		// The list is hidden: the task is the page, and its name the main heading.
		await expect(
			canvas.getByRole('heading', { level: 1, name: 'Dachrinne reinigen' }),
		).toBeVisible();
	},
});
