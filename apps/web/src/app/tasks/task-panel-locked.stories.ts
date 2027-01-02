import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import type { MessageKey } from '@wegweiser/shared';
import { expect, fireEvent, userEvent, waitFor } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideFields } from '#/fields/testing/fake-fields-api';
import { provideAttachments } from '#/files/testing/fake-attachments-api';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { provideProviders } from '#/providers/testing/fake-providers-api';
import { TaskPanelComponent } from '#/tasks/task-panel';
import { TaskRouteState } from '#/tasks/task-route-state';
import { exampleDetail } from '#/tasks/testing/example-task';
import { provideTasks } from '#/tasks/testing/fake-tasks-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const TASK = exampleDetail();
const task = signal(TASK);

/**
 * A task that is archived while a person types in it. A browser fires `blur` for a control that is
 * taken away with the focus; the DOM of the specs does not.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [TaskPanelComponent],
	selector: 'app-task-panel-locked-story',
	template: '<app-task-panel [task]="task()" />',
})
class TaskPanelLockedStory {
	protected readonly task = task;
}

const meta = preview.meta({
	beforeEach() {
		task.set(TASK);
	},
	component: TaskPanelLockedStory,
	decorators: [
		applicationConfig({
			providers: [
				provideProjects(),
				provideFields(),
				provideProviders(),
				// Whatever is sent would be told with another reason.
				provideTasks({ refuse: 'request_failed' }),
				provideAttachments(),
				provideFakeSession(BOARD_ME),
				provideRouter([]),
				TaskRouteState,
			],
		}),
	],
	title: 'Tasks/Task panel/Locked',
});

/**
 * @param alert - Finds the one message on the page.
 * @param label - The name of the field it must be about.
 */
async function expectKept(alert: () => HTMLElement, label: MessageKey): Promise<void> {
	await waitFor(async () => expect(alert()).toHaveFocus());
	const reason = t('projects.problem.archived');
	await expect(alert()).toHaveTextContent(t('tasks.panel.unsaved', { field: t(label), reason }));
}

export const TypedName = meta.story({
	async play({ canvas }) {
		await userEvent.type(canvas.getByLabelText(t('tasks.panel.name')), ' am Hof');
		task.set({ ...TASK, archived: true });
		await expectKept(() => canvas.getByRole('alert'), 'tasks.panel.name');
		await expect(
			canvas.getByText(t('tasks.panel.typed', { text: 'Dachrinne reinigen am Hof' })),
		).toBeVisible();
	},
});

export const TypedDueDate = meta.story({
	async play({ canvas }) {
		const control = canvas.getByLabelText(t('tasks.column.due'));
		control.focus();
		await fireEvent.input(control, { target: { value: '2027-02-01' } });
		task.set({ ...TASK, archived: true });
		await expectKept(() => canvas.getByRole('alert'), 'tasks.column.due');
	},
});

export const TypedDescription = meta.story({
	async play({ canvas }) {
		const name = t('tasks.panel.description');
		await userEvent.click(await canvas.findByRole('textbox', { name }));
		await userEvent.keyboard('Neu');
		task.set({ ...TASK, archived: true });
		await expectKept(() => canvas.getByRole('alert'), 'tasks.panel.description');
	},
});
