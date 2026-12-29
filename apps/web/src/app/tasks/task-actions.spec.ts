/* oxlint-disable typescript/prefer-readonly-parameter-types -- test data is mutable */
import { TestBed } from '@angular/core/testing';
import { afterEach, assert, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { EXAMPLE_PROJECT, SECTIONS, TASKS } from '#/projects/testing/example-project';
import { type FakeProjectsApi, provideProjects } from '#/projects/testing/fake-projects-api';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { type ActionsPage, TaskActions } from '#/tasks/task-actions';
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

const PAGE: ActionsPage = { projectId: () => EXAMPLE_PROJECT.id };

function setup(page = PAGE): Setup {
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
	actions.attach(page);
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

	it('says how a move ended, also when it was not sent', async () => {
		const { actions, tasks } = setup();
		const first = actions.move(TASK, { index: 1 });

		await expect(actions.move(TASK, { index: 2 })).resolves.toBe('skipped');

		answer(tasks, 0);

		await expect(first).resolves.toBe('moved');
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

	it('believes the second load after a tick, even when it shows something else', async () => {
		const { actions, tasks } = setup();
		const result = actions.tick(TASK, true);
		answer(tasks, 0);
		await result;
		actions.see(EXAMPLE_PROJECT.tasks);

		expect(actions.ticks().get(TASK.id)).toMatchObject({ arrivals: 1, done: true });

		actions.see(EXAMPLE_PROJECT.tasks);

		expect(actions.ticks().size).toBe(0);
	});

	it('says that a move was refused, loads again and allows the next one', async () => {
		const { actions, projects, tasks } = setup();
		const before = projects.reloads;
		const result = actions.move(TASK, { index: 1 });
		answer(tasks, 0, 'not_found');

		await expect(result).resolves.toBe('refused');
		expect(actions.moving()).toBeNull();
		expect(actions.notice()).toBeNull();
		expect(actions.problems()).toMatchObject([{ key: TASK.id }]);
		expect(projects.reloads).toBe(before + 1);
	});

	it('keeps the focus of a refusal away when the page says so', async () => {
		const { actions, tasks } = setup({ takesFocus: () => false });
		const result = actions.tick(TASK, true);
		answer(tasks, 0, 'not_found');
		await result;

		expect(actions.problems()).toMatchObject([{ key: TASK.id, takesFocus: false }]);
	});

	it('fails to add on a page without a project, and the next ones still work', async () => {
		const { actions, tasks } = setup({});

		await expect(actions.add(SECTIONS.todo, 'Laub rechen')).rejects.toThrow('no project');
		expect(tasks.calls).toHaveLength(0);

		actions.attach({ projectId: () => EXAMPLE_PROJECT.id });
		const next = actions.add(SECTIONS.todo, 'Schnee schieben');
		await settled();
		answer(tasks, 0, 'not_found');

		await expect(next).resolves.toBe('refused');
		expect(actions.problems()).toHaveLength(1);

		// Nothing counts as running any more, so a new change clears the old refusal.
		const tick = actions.tick(TASK, true);

		expect(actions.problems()).toHaveLength(0);

		answer(tasks, 1);
		await tick;
	});

	it('sends a queued new task to the project it was typed in', async () => {
		const shown = { id: EXAMPLE_PROJECT.id };
		const { actions, tasks } = setup({ projectId: () => shown.id });
		const first = actions.add(SECTIONS.todo, 'Laub rechen');
		const second = actions.add(SECTIONS.todo, 'Schnee schieben');
		await settled();
		shown.id = '5d2f6a0c-8a3e-4b6e-8f0a-2b1c9d7e4f22';
		answer(tasks, 0);
		await first;
		await settled();

		expect(tasks.calls[1]?.args[0]).toBe(EXAMPLE_PROJECT.id);

		answer(tasks, 1);
		await second;
	});

	it.each([
		{ added: 'added', refusal: undefined },
		{ added: 'refused', refusal: 'not_found' },
	] as const)(
		'does not announce a task queued before a reset that is $added after it',
		async ({ added, refusal }) => {
			const { actions, tasks } = setup();
			const first = actions.add(SECTIONS.todo, 'Eins');
			const second = actions.add(SECTIONS.todo, 'Zwei');
			await settled();
			actions.reset();
			answer(tasks, 0);
			await first;
			await settled();
			answer(tasks, 1, refusal);

			await expect(second).resolves.toBe(added);
			expect(actions.notice()).toBeNull();
			expect(actions.problems()).toHaveLength(0);
		},
	);

	it('forgets everything with a reset, and later answers of before stay quiet', async () => {
		const { actions, projects, tasks } = setup();
		const tick = actions.tick(TASK, true);
		const move = actions.move(TASK, { index: 1 });
		actions.reset();

		expect([actions.ticks().size, actions.moving()]).toStrictEqual([0, null]);

		const before = projects.reloads;
		answer(tasks, 0);
		answer(tasks, 1, 'not_found');
		await Promise.all([tick, move]);

		expect(actions.notice()).toBeNull();
		expect(actions.problems()).toHaveLength(0);
		expect(actions.ticks().size).toBe(0);
		expect(projects.reloads).toBe(before + 1);
	});
});
