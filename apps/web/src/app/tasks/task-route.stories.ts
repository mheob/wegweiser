/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import {
	provideHttpClient,
	type HttpInterceptorFn,
	HttpResponse,
	withInterceptors,
} from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { API_PATHS } from '@wegweiser/shared';
import { of, throwError } from 'rxjs';
import { expect } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { EXAMPLE_PROJECT, TASKS } from '#/projects/testing/example-project';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { TaskRoute } from '#/tasks/task-route';
import { exampleDetail } from '#/tasks/testing/example-task';
import { memoryStorage } from '#/tasks/testing/memory-storage';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const PROJECT = `${API_PATHS.projects}/${EXAMPLE_PROJECT.id}`;

/** What the page reads; anything else fails. */
const READS = new Map<string, unknown>([
	[API_PATHS.projects, { projects: [] }],
	[PROJECT, EXAMPLE_PROJECT],
	[`${PROJECT}/people`, { people: [] }],
	[`${API_PATHS.tasks}/${TASKS.gutter}`, exampleDetail()],
]);

const answers: HttpInterceptorFn = (request) =>
	READS.has(request.url)
		? of(new HttpResponse({ body: READS.get(request.url), status: 200 }))
		: throwError(() => new Error(request.url));

/** The address of the open task, as the router would hold it. */
const ADDRESS = {
	paramMap: convertToParamMap({ id: TASKS.gutter }),
	routeConfig: { path: 'aufgaben/:id' },
};

const route = {
	paramMap: of(convertToParamMap({})),
	snapshot: { firstChild: ADDRESS },
};

const providers = [
	provideHttpClient(withInterceptors([answers])),
	provideRouter([]),
	{ provide: ActivatedRoute, useValue: route },
	provideFakeSession(BOARD_ME),
	{ provide: SETTINGS_STORAGE, useFactory: memoryStorage },
];

const meta = preview.meta({
	component: TaskRoute,
	decorators: [applicationConfig({ providers })],
	title: 'Tasks/Task page',
});

export const BesideTheList = meta.story({
	async play({ canvas }) {
		await expect(
			await canvas.findByRole('heading', { level: 1, name: EXAMPLE_PROJECT.name }),
		).toBeVisible();
		await expect(
			await canvas.findByRole('heading', { level: 2, name: 'Dachrinne reinigen' }),
		).toBeVisible();
	},
});

export const AloneWhenNarrow = meta.story({
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		await expect(await canvas.findByLabelText(t('tasks.panel.name'))).toBeVisible();
		// The list is hidden: the task is the page, and its name the main heading.
		await expect(
			canvas.getByRole('heading', { level: 1, name: 'Dachrinne reinigen' }),
		).toBeVisible();
	},
});
