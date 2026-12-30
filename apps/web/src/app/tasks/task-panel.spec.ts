import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { assert, describe, expect, it } from 'vite-plus/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { TaskPanelComponent } from '#/tasks/task-panel';
import { TaskRouteState } from '#/tasks/task-route-state';
import { exampleDetail } from '#/tasks/testing/example-task';
import { provideTasks } from '#/tasks/testing/fake-tasks-api';

describe(TaskPanelComponent, () => {
	it('still shows the description when the editor cannot be loaded', async () => {
		TestBed.configureTestingModule({
			deferBlockBehavior: DeferBlockBehavior.Manual,
			providers: [
				provideProjects(),
				provideTasks(),
				provideFakeSession(BOARD_ME),
				provideRouter([]),
				TaskRouteState,
			],
		});
		const fixture = TestBed.createComponent(TaskPanelComponent);
		fixture.componentRef.setInput('task', exampleDetail());
		await fixture.whenStable();
		const [editor] = await fixture.getDeferBlocks();

		await editor.render(DeferBlockState.Error);

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		expect(host.querySelector('[role="alert"]')?.textContent).toContain(
			'Der Editor konnte nicht geladen werden.',
		);
		expect(host.querySelector('app-rich-text-view')?.textContent).toContain('Vor dem Winter.');
	});
});
