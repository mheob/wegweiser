/* oxlint-disable typescript/prefer-readonly-parameter-types -- test doubles are mutable */
import type { EnvironmentProviders, Provider } from '@angular/core';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import type { MeResponse, ProjectDetail } from '@wegweiser/shared';
import { of } from 'rxjs';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { EXAMPLE_PROJECT } from '#/projects/testing/example-project';
import { type FakeProjectsApi, provideProjects } from '#/projects/testing/fake-projects-api';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { type FakeTasksApi, provideTasks, type TasksAnswers } from '#/tasks/testing/fake-tasks-api';
import { memoryStorage } from '#/tasks/testing/memory-storage';
import type { TaskViewSettings } from '#/tasks/view-settings';

/** What a spec or story of the project page chooses. */
interface ProjectPageOptions {
	readonly project?: ProjectDetail;
	readonly me?: MeResponse;
	/** How task changes are answered. */
	readonly answers?: TasksAnswers;
	/** What the device keeps; `null` is a blocked storage. */
	readonly storage?: Storage | null;
	/** The view the person chose before. */
	readonly view?: TaskViewSettings['view'];
}

/** The doubles behind the page. */
interface Fakes {
	projects?: FakeProjectsApi;
	tasks?: FakeTasksApi;
}

function storageWith(me: MeResponse, view: TaskViewSettings['view'] | undefined): Storage {
	const storage = memoryStorage();
	if (view !== undefined) storage.setItem(`wg.taskView.${me.id}`, JSON.stringify({ view }));
	return storage;
}

/**
 * @param options - The project, the person and the answers.
 * @param fakes - Receives the doubles.
 * @returns What the project page needs, without a server.
 */
function projectPageProviders(
	options: ProjectPageOptions = {},
	fakes: Fakes = {},
): (EnvironmentProviders | Provider)[] {
	const { answers, me = BOARD_ME, project = EXAMPLE_PROJECT, storage, view } = options;
	return [
		provideProjects(undefined, { detail: project }, (fake) => {
			fakes.projects = fake;
		}),
		provideTasks(answers, (fake) => {
			fakes.tasks = fake;
		}),
		provideFakeSession(me),
		provideRouter([]),
		{
			provide: ActivatedRoute,
			useValue: { paramMap: of(convertToParamMap({ id: project.id })) },
		},
		{
			provide: SETTINGS_STORAGE,
			useFactory: () => (storage === undefined ? storageWith(me, view) : storage),
		},
	];
}

export type { Fakes, ProjectPageOptions };
export { projectPageProviders };
