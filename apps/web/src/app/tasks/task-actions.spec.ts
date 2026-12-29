/* oxlint-disable typescript/prefer-readonly-parameter-types -- test data is mutable */
import { TestBed } from '@angular/core/testing';
import { afterEach, assert, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { EXAMPLE_PROJECT, SECTIONS, TASKS } from '#/projects/testing/example-project';
import { type FakeProjectsApi, provideProjects } from '#/projects/testing/fake-projects-api';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { TaskActions } from '#/tasks/task-actions';
import { type FakeTasksApi, provideTasks } from '#/tasks/testing/fake-tasks-api';
import { settled } from '#/tasks/testing/settled';

const TASK = { id: TASKS.gutter, name: 'Dachrinne reinigen' };

const completedAll = EXAMPLE_PROJECT.tasks.map((task) => ({
	...task,
	completedAt: '2027-01-05T10:00:00.000Z',
}));

interface Setup {
	readonly actions: TaskActions;
	readonly tasks: FakeTasksApi;
	readonly projects: FakeProjectsApi;
	readonly session: FakeSession;
}

function setup(): Setup {
	const fakes: { tasks?: FakeTasksApi; projects?: FakeProjectsApi } = {};
	const session = new FakeSession(BOARD_ME);
	TestBed.configureTestingModule({
		providers: [
			TaskActions,
			provideProjects(undefined, {}, (fake) => {
				fakes.projects = fake;
			}),
			provideTasks({ hold: true }, (fake) => {
				fakes.tasks = fake;
			}),
			{ provide: SessionStore, useValue: session },
			{ provide: SETTINGS_STORAGE, useValue: null },
		],
	});
	const actions = TestBed.inject(TaskActions);
	actions.attach({ projectId: () => EXAMPLE_PROJECT.id });
	const { projects, tasks } = fakes;
	assert(tasks && projects);
	return { actions, projects, session, tasks };
}

function answer(tasks: FakeTasksApi, call: number, refusal?: 'not_found'): void {
	tasks.calls[call]?.answer(refusal);
}

describe(TaskActions, () => {
	afterEach(() => {
		TestBed.resetTestingModule();
	});

	it('ignores a second tick while the first is on its way', async () => {
		const { actions, tasks } = setup();
		const first = actions.tick(TASK, true);

		await expect(actions.tick(TASK, false)).resolves.toBe(false);
		expect(tasks.calls).toHaveLength(1);

		answer(tasks, 0);
		await first;
	});

	it('keeps a tick until a load shows it', async () => {
		const { actions, tasks } = setup();
		const result = actions.tick(TASK, true);

		expect(actions.ticks().get(TASK.id)).toMatchObject({ done: true, sent: false });

		answer(tasks, 0);

		await expect(result).resolves.toBe(true);
		expect(actions.notice()).toStrictEqual({ key: 'tasks.list.completed', name: TASK.name });

		actions.see(EXAMPLE_PROJECT.tasks);

		expect(actions.ticks().get(TASK.id)).toMatchObject({ done: true, sent: true });

		actions.see(completedAll);

		expect(actions.ticks().size).toBe(0);
	});

	it('drops a refused tick, says why and loads again', async () => {
		const { actions, projects, tasks } = setup();
		const before = projects.reloads;
		const result = actions.tick(TASK, true);
		answer(tasks, 0, 'not_found');

		await expect(result).resolves.toBe(false);
		expect(actions.ticks().size).toBe(0);
		expect(actions.problems()).toMatchObject([{ key: TASK.id, takesFocus: true }]);
		expect(projects.reloads).toBe(before + 1);
	});

	it('moves one task at a time, until a load after the answer', async () => {
		const { actions, tasks } = setup();
		const first = actions.move(TASK, { index: 1 });
		await actions.move(TASK, { index: 2 });

		expect(tasks.calls).toHaveLength(1);

		actions.see(EXAMPLE_PROJECT.tasks);

		expect(actions.moving()).toStrictEqual({ sent: false });

		answer(tasks, 0);
		await first;

		expect(actions.moving()).toStrictEqual({ sent: true });

		actions.see(EXAMPLE_PROJECT.tasks);

		expect(actions.moving()).toBeNull();
	});

	it('sends new tasks one after the other, in order', async () => {
		const { actions, tasks } = setup();
		const first = actions.add(SECTIONS.todo, 'Laub rechen');
		const second = actions.add(SECTIONS.todo, 'Schnee schieben');
		await settled();

		expect(tasks.calls).toHaveLength(1);

		answer(tasks, 0, 'not_found');

		await expect(first).resolves.toBe('refused');

		await settled();

		expect(tasks.calls[1]?.args).toStrictEqual([
			EXAMPLE_PROJECT.id,
			{ name: 'Schnee schieben', sectionId: SECTIONS.todo },
		]);

		answer(tasks, 1);

		await expect(second).resolves.toBe('added');
		expect(actions.problems()).toHaveLength(1);
	});

	it('does not send a queued new task for another account', async () => {
		const { actions, session, tasks } = setup();
		const first = actions.add(SECTIONS.todo, 'Laub rechen');
		const second = actions.add(SECTIONS.todo, 'Schnee schieben');
		await settled();
		session.set(ADMIN_ME);
		answer(tasks, 0);
		await first;

		await expect(second).resolves.toBe('dropped');
		expect(tasks.calls).toHaveLength(1);
	});
});
