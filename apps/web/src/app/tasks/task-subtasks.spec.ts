/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { TaskDetail } from '@wegweiser/shared';
import { afterEach, assert, describe, expect, it } from 'vite-plus/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { TaskRouteState } from '#/tasks/task-route-state';
import { TaskSaves } from '#/tasks/task-saves';
import { TaskSubtasksComponent } from '#/tasks/task-subtasks';
import { CHILD_ID, exampleDetail } from '#/tasks/testing/example-task';
import { type FakeTasksApi, provideTasks, type TasksAnswers } from '#/tasks/testing/fake-tasks-api';
import { settled } from '#/tasks/testing/settled';

interface Page {
	readonly host: HTMLElement;
	readonly tasks: FakeTasksApi;
}

async function render(
	editable: boolean,
	answers: TasksAnswers = {},
	task: TaskDetail = exampleDetail(),
): Promise<Page> {
	const fakes: { tasks?: FakeTasksApi } = {};
	TestBed.configureTestingModule({
		providers: [
			provideProjects(),
			provideTasks(answers, (fake) => {
				fakes.tasks = fake;
			}),
			provideFakeSession(BOARD_ME),
			provideRouter([]),
			TaskRouteState,
			TaskSaves,
		],
	});
	const fixture = TestBed.createComponent(TaskSubtasksComponent);
	fixture.componentRef.setInput('task', task);
	fixture.componentRef.setInput('editable', editable);
	const host: unknown = fixture.nativeElement;
	assert(host instanceof HTMLElement);
	document.body.append(host);
	await fixture.whenStable();
	// The API is injected with the component, so the fake exists now.
	assert(fakes.tasks);
	return { host, tasks: fakes.tasks };
}

describe(TaskSubtasksComponent, () => {
	afterEach(() => {
		document.body.replaceChildren();
	});

	it('ticks a sub-task off and takes back a refused tick', async () => {
		const { host, tasks } = await render(true, { refuse: 'not_found' });
		const box = host.querySelector<HTMLInputElement>(`#subtask-check-${CHILD_ID}`);
		assert(box);
		box.click();
		await settled();
		TestBed.tick();

		expect(tasks.calls.map(({ method }) => method)).toStrictEqual(['complete']);
		expect(box.checked).toBe(false);
		expect(host.querySelector('[role="alert"]')?.textContent).toContain('Laub entfernen');
	});

	it('only shows the sub-tasks when they may not be changed', async () => {
		const { host } = await render(false);

		expect(host.textContent).toContain('Laub entfernen');
		expect(host.querySelector('input, form')).toBeNull();
	});
});
