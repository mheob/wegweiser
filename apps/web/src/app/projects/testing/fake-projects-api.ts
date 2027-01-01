/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { HttpErrorResponse } from '@angular/common/http';
import type { Provider } from '@angular/core';
import { signal } from '@angular/core';
import type {
	CreatedResponse,
	CreateProjectRequest,
	ProjectDetail,
	ProjectHistoryResponse,
	ProjectListResponse,
	ProjectPeopleResponse,
	RightsResponse,
	SetRightsRequest,
	UpdateSectionRequest,
} from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { ProjectsApi } from '#/projects/projects-api';
import { EXAMPLE_PROJECT } from '#/projects/testing/example-project';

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

const PAULA = { active: true, id: 'cccccccc-0000-4000-8000-000000000001', name: 'Paula Probe' };

/** Invented rights of the example project, with one exception for a person no longer active. */
const EXAMPLE_RIGHTS: RightsResponse = {
	people: [
		{ level: 'read', person: PAULA },
		{
			level: 'write',
			person: { active: false, id: 'cccccccc-0000-4000-8000-000000000003', name: 'Alt Beispiel' },
		},
	],
	roles: { admin: 'manage', board: 'delete', property_management: 'write' },
};

const EXAMPLE_CANDIDATES: ProjectPeopleResponse = {
	people: [
		{ active: true, id: 'cccccccc-0000-4000-8000-000000000002', name: 'Otto Muster' },
		PAULA,
	],
};

const EXAMPLE_HISTORY: ProjectHistoryResponse = {
	entries: [
		{
			actor: PAULA,
			at: '2027-01-04T10:00:00.000Z',
			id: '1',
			taskName: 'Laub entsorgen',
		},
	],
};

/**
 * @param value - What a loaded read answers.
 * @returns A resource that holds it.
 */
function loaded(value: unknown): object {
	return { error: (): undefined => undefined, hasValue: (): boolean => true, value: signal(value) };
}

/** The answer of a creation in a story. */
interface ProjectsAnswers {
	/** A list that is still on its way, or that could not be loaded. Without it, the list is there. */
	readonly list?: 'error' | 'loading';
	readonly create?: ApiResult<CreatedResponse>;
	/** The refusal of every change in the project settings. Without it, they work. */
	readonly change?: ApiResult<never>;
	/** The one project every id answers with, or how its load stands. Without it, the example. */
	readonly detail?: ProjectDetail | 'loading' | 'missing';
}

/** A `ProjectsApi` for stories and specs: the list is given, a creation adds to it. */
class FakeProjectsApi {
	public readonly received: CreateProjectRequest[] = [];
	public readonly sentRights: SetRightsRequest[] = [];
	/** How often the list was asked to load again. */
	public reloads = 0;
	/** The changes of the fake arrive at once. */
	public readonly upToDate = signal(true).asReadonly();
	private readonly list;
	public readonly projects;
	/** The project `project()` answers; a story changes it as a reload would. */
	public readonly detail;
	/** The status of a failed load of the project; a story sets and clears it. */
	public readonly failure = signal<number | null>(null);

	public constructor(
		list: ProjectListResponse,
		private readonly answers: ProjectsAnswers,
	) {
		this.list = signal(list);
		this.detail = signal(typeof answers.detail === 'object' ? answers.detail : EXAMPLE_PROJECT);
		this.projects = {
			error: (): Error | undefined => (answers.list === 'error' ? new Error('list') : undefined),
			hasValue: (): boolean => answers.list === undefined,
			isLoading: (): boolean => answers.list === 'loading',
			reload: (): boolean => {
				this.reloads += 1;
				return true;
			},
			value: this.list.asReadonly(),
		};
	}

	public project(): object {
		const state = this.answers.detail;
		const missing = new HttpErrorResponse({ status: 404 });
		const offline = new HttpErrorResponse({ status: 0 });
		return {
			error: (): Error | undefined => {
				if (state === 'missing') return missing;
				return this.failure() === null ? undefined : offline;
			},
			hasValue: (): boolean =>
				state !== 'loading' && state !== 'missing' && this.failure() === null,
			value: this.detail.asReadonly(),
		};
	}

	public rights(): object {
		return loaded(EXAMPLE_RIGHTS);
	}

	public async loadRights(): Promise<ApiResult<RightsResponse>> {
		await Promise.resolve();
		return { ok: true, value: EXAMPLE_RIGHTS };
	}

	public candidates(): object {
		return loaded(EXAMPLE_CANDIDATES);
	}

	public history(): object {
		return loaded(EXAMPLE_HISTORY);
	}

	public async rename(_id: string, name: string): Promise<ApiResult> {
		return this.change((project) => ({ ...project, name }));
	}

	public async archive(): Promise<ApiResult> {
		return this.change((project) => ({ ...project, archived: true }));
	}

	public async restore(): Promise<ApiResult> {
		return this.change((project) => ({ ...project, archived: false }));
	}

	public async setRights(_id: string, rights: SetRightsRequest): Promise<ApiResult> {
		this.sentRights.push(rights);
		return this.change((project) => ({ ...project }));
	}

	public async createSection(_id: string, name: string): Promise<ApiResult> {
		const id = '44444444-4444-4444-8444-444444444444';
		return this.change((project) => ({
			...project,
			sections: [...project.sections, { id, name }],
		}));
	}

	public async updateSection(id: string, changes: UpdateSectionRequest): Promise<ApiResult> {
		return this.change((project) => {
			const section = project.sections.find((entry) => entry.id === id);
			if (section === undefined) return project;
			const renamed = { id, name: changes.name ?? section.name };
			const others = project.sections.filter((entry) => entry.id !== id);
			const index = changes.index ?? project.sections.indexOf(section);
			const sections = [...others.slice(0, index), renamed, ...others.slice(index)];
			return { ...project, sections };
		});
	}

	public async deleteSection(id: string): Promise<ApiResult> {
		return this.change((project) => ({
			...project,
			sections: project.sections.filter((section) => section.id !== id),
		}));
	}

	/**
	 * @param next - The project after the change.
	 * @returns Success, or the refusal of the story.
	 */
	private async change(next: (project: ProjectDetail) => ProjectDetail): Promise<ApiResult> {
		await Promise.resolve();
		if (this.answers.change !== undefined) return this.answers.change;
		// After the answer, as the reload of the real one.
		setTimeout(() => {
			this.detail.update(next);
		}, 0);
		return { ok: true, value: undefined };
	}

	public reload(): void {
		this.failure.set(null);
		this.reloads += 1;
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
export { EXAMPLE_PROJECTS, EXAMPLE_RIGHTS, provideProjects };
