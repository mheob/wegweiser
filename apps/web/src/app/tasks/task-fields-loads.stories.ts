/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { applicationConfig } from '@storybook/angular-vite';
import type { SetFieldValueRequest } from '@wegweiser/shared';
import { expect, fn, userEvent, waitFor } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideStubRouter } from '#/auth/testing/stub-router';
import { FIELDS } from '#/fields/testing/example-fields';
import { TASK_FIELDS, withoutFields } from '#/fields/testing/example-task-fields';
import { provideFields } from '#/fields/testing/fake-fields-api';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { provideProviders } from '#/providers/testing/fake-providers-api';
import { TaskFieldsComponent } from '#/tasks/task-fields';
import { TaskRouteState } from '#/tasks/task-route-state';
import { TaskSaves } from '#/tasks/task-saves';
import { exampleDetail } from '#/tasks/testing/example-task';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const TASK = exampleDetail({ fields: [...TASK_FIELDS] });
const task = signal(TASK);
const editable = signal(true);
const sent = fn<(fieldId: string, request: SetFieldValueRequest) => void>();

/**
 * The fields while the task loads again. A browser fires `blur` for a control that is taken away with
 * the focus; the DOM of the specs does not.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [TaskFieldsComponent],
	selector: 'app-task-fields-loads-story',
	template: '<app-task-fields [task]="task()" [editable]="editable()" />',
})
class TaskFieldsLoadsStory {
	protected readonly task = task;
	protected readonly editable = editable;
}

const meta = preview.meta({
	beforeEach() {
		task.set(TASK);
		editable.set(true);
		sent.mockClear();
	},
	component: TaskFieldsLoadsStory,
	decorators: [
		applicationConfig({
			providers: [
				provideProjects(),
				provideFields(undefined, { sent }),
				provideProviders(),
				provideFakeSession(BOARD_ME),
				provideStubRouter(),
				TaskRouteState,
				TaskSaves,
			],
		}),
	],
	title: 'Tasks/Task fields/Loads',
});

/** Someone deletes the field in which the person types. */
export const TypedFieldGone = meta.story({
	async play({ canvas }) {
		await userEvent.type(canvas.getByLabelText('Aktenzeichen'), '-B');
		task.set({ ...TASK, fields: withoutFields(FIELDS.reference) });
		const reason = t('tasks.fields.gone');
		const text = t('tasks.panel.unsaved', { field: 'Aktenzeichen', reason });
		await waitFor(async () => expect(canvas.getByRole('alert')).toHaveFocus());
		await expect(canvas.getByRole('alert')).toHaveTextContent(text);
		await expect(canvas.getByText(t('tasks.panel.typed', { text: 'AZ 12/2027-B' }))).toBeVisible();
		await expect(sent).not.toHaveBeenCalled();
	},
});

/** The right to write goes away, or the project is archived: nothing is sent any more. */
export const TypedAndLocked = meta.story({
	async play({ canvas }) {
		await userEvent.type(canvas.getByLabelText('Aktenzeichen'), '-B');
		task.set({ ...TASK, archived: true });
		editable.set(false);
		const reason = t('projects.problem.archived');
		await expect(
			await canvas.findByText(t('tasks.panel.unsaved', { field: 'Aktenzeichen', reason })),
		).toBeVisible();
		await expect(canvas.getByText(t('tasks.panel.typed', { text: 'AZ 12/2027-B' }))).toBeVisible();
		await expect(sent).not.toHaveBeenCalled();
	},
});

/** A date without a change is no loss: the focus goes to the next field. */
export const VisitedDateGone = meta.story({
	async play({ canvas }) {
		canvas.getByLabelText('Letzte Prüfung').focus();
		task.set({ ...TASK, fields: withoutFields(FIELDS.inspection) });
		await waitFor(async () => expect(canvas.getByLabelText('Ort')).toHaveFocus());
		await expect(canvas.queryByRole('alert')).not.toBeInTheDocument();
		await expect(sent).not.toHaveBeenCalled();
	},
});
