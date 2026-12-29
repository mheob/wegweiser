/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { Provider } from '@angular/core';
import { signal } from '@angular/core';
import type { CreatedResponse, CreateProjectRequest, ProjectListResponse } from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { ProjectsApi } from '#/projects/projects-api';

/** Invented projects, as the API answers them for a person with `manage` on the archived one. */
const EXAMPLE_PROJECTS: ProjectListResponse = {
	projects: [
		{
			archived: false,
			id: '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11',
			level: 'manage',
			name: 'Gartenpflege',
			openTasks: 1,
		},
		{
			archived: false,
			id: '5d2f6a0c-8a3e-4b6e-8f0a-2b1c9d7e4f22',
			level: 'write',
			name: 'Treppenhaus',
			openTasks: 3,
		},
		{
			archived: true,
			id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
			level: 'manage',
			name: 'Winterdienst',
			openTasks: 0,
		},
	],
};

/** The answer of a creation in a story. */
interface ProjectsAnswers {
	/** A list that is still on its way, or that could not be loaded. Without it, the list is there. */
	readonly list?: 'error' | 'loading';
	readonly create?: ApiResult<CreatedResponse>;
}

/** A `ProjectsApi` for stories and specs: the list is given, a creation adds to it. */
class FakeProjectsApi {
	public readonly received: CreateProjectRequest[] = [];
	/** How often the list was asked to load again. */
	public reloads = 0;
	private readonly list;
	public readonly projects;

	public constructor(
		list: ProjectListResponse,
		private readonly answers: ProjectsAnswers,
	) {
		this.list = signal(list);
		this.projects = {
			error: (): Error | undefined => (answers.list === 'error' ? new Error('list') : undefined),
			hasValue: (): boolean => answers.list === undefined,
			reload: (): boolean => {
				this.reloads += 1;
				return true;
			},
			value: this.list.asReadonly(),
		};
	}

	public async create(input: CreateProjectRequest): Promise<ApiResult<CreatedResponse>> {
		this.received.push(input);
		await Promise.resolve();
		const id = '9b2d5b1e-1c4a-4c8e-9a3f-6d7e8f901234';
		const answer = this.answers.create ?? { ok: true, value: { id } };
		if (answer.ok) {
			this.list.update(({ projects }) => ({
				projects: [
					...projects,
					{ archived: false, id, level: 'manage', name: input.name, openTasks: 0 },
				],
			}));
		}
		return answer;
	}
}

/**
 * @param list - The projects the fake shows.
 * @param answers - The answers of the changes.
 * @param created - Receives the fake, so a story can read what it got.
 * @returns A provider that puts the fake in place of `ProjectsApi`.
 */
function provideProjects(
	list: ProjectListResponse = EXAMPLE_PROJECTS,
	answers: ProjectsAnswers = {},
	created?: (fake: FakeProjectsApi) => void,
): Provider {
	return {
		provide: ProjectsApi,
		useFactory: () => {
			const fake = new FakeProjectsApi(list, answers);
			created?.(fake);
			return fake;
		},
	};
}

export type { FakeProjectsApi, ProjectsAnswers };
export { EXAMPLE_PROJECTS, provideProjects };
