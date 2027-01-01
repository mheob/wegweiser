/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { applicationConfig } from '@storybook/angular-vite';
import type { SetFieldValueRequest } from '@wegweiser/shared';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideStubRouter } from '#/auth/testing/stub-router';
import { FIELDS } from '#/fields/testing/example-fields';
import { TASK_FIELDS, withFieldValue, withoutFields } from '#/fields/testing/example-task-fields';
import { provideFields } from '#/fields/testing/fake-fields-api';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { provideProviders } from '#/providers/testing/fake-providers-api';
import { TaskFieldsComponent } from '#/tasks/task-fields';
import { TaskRouteState } from '#/tasks/task-route-state';
import { TaskSaves } from '#/tasks/task-saves';
import { exampleDetail } from '#/tasks/testing/example-task';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** The index of the last entry, for `at`. */
const LAST = -1;

const TASK = exampleDetail({ fields: [...TASK_FIELDS] });
const task = signal(TASK);
const editable = signal(true);
/** Whether the task is open: closing it sends what was typed and not left. */
const open = signal(true);
const sent = fn<(fieldId: string, request: SetFieldValueRequest) => void>();

/**
 * The fields while the task loads again. A browser fires `blur` for a control that is taken away with
 * the focus; the DOM of the specs does not.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [TaskFieldsComponent],
	selector: 'app-task-fields-loads-story',
	template: '@if (open()) { <app-task-fields [task]="task()" [editable]="editable()" /> }',
})
class TaskFieldsLoadsStory {
	protected readonly task = task;
	protected readonly editable = editable;
	protected readonly open = open;
}

/** The date of the task after someone else changed it. */
const THEIR_DATE = '2027-05-20';
const THEIR_FIELDS = withFieldValue(FIELDS.inspection, THEIR_DATE);

/**
 * Types a part of a date. Synthetic keys do not reach the parts of the control, so it gets the state
 * that Chromium leaves then: no value, and `badInput`.
 *
 * @param control - The date field.
 */
function halfType(control: HTMLElement): void {
	if (!(control instanceof HTMLInputElement)) throw new TypeError('not an input');
	control.focus();
	control.value = '';
	Object.defineProperty(control, 'validity', { value: { badInput: true } });
	control.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * There is no text to tell of a half-typed date.
 *
 * @param canvasElement - The story.
 * @param lose - Takes the control away.
 */
async function loseHalfDate(canvasElement: HTMLElement, lose: () => void): Promise<void> {
	const canvas = within(canvasElement);
	halfType(canvas.getByLabelText('Letzte Prüfung'));
	lose();
	await waitFor(async () => expect(canvas.queryByLabelText('Letzte Prüfung')).toBeNull());
	await expect(canvas.queryByRole('alert')).not.toBeInTheDocument();
}

const meta = preview.meta({
	beforeEach() {
		task.set(TASK);
		editable.set(true);
		open.set(true);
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

/** A browser takes a field out to give it another place: the person goes on typing where they were. */
export const TypedWhileOrderChanges = meta.story({
	async play({ canvas }) {
		const control = canvas.getByLabelText('Aktenzeichen');
		await userEvent.type(control, '-B');
		const fields = [...TASK.fields];
		fields.reverse();
		task.set({ ...TASK, fields });
		await waitFor(async () =>
			expect(canvas.getAllByRole('textbox').at(LAST)).toHaveAccessibleName('Aktenzeichen'),
		);
		await waitFor(async () => expect(control).toHaveFocus());
		await userEvent.keyboard('C');
		await expect(control).toHaveValue('AZ 12/2027-BC');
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

/** What was half typed is gone with its control: the date of someone else stays when it is back. */
export const HalfDateLocked = meta.story({
	async play({ canvas, canvasElement }) {
		await loseHalfDate(canvasElement, () => {
			editable.set(false);
		});
		task.set({ ...TASK, fields: THEIR_FIELDS });
		editable.set(true);
		const control = await canvas.findByLabelText('Letzte Prüfung');
		await expect(control).toHaveValue(THEIR_DATE);
		await userEvent.click(control);
		await userEvent.type(canvas.getByLabelText('Aktenzeichen'), '-B');
		await userEvent.tab();
		// The changes are sent one after the other: the date would be the first.
		await waitFor(async () => expect(sent).toHaveBeenCalled());
		await expect(sent.mock.calls.map(([id]) => id)).toStrictEqual([FIELDS.reference]);
	},
});

/** As above, for a field that was deleted and is there again, and a task that is closed then. */
export const HalfDateGone = meta.story({
	async play({ canvas, canvasElement }) {
		await loseHalfDate(canvasElement, () => {
			task.set({ ...TASK, fields: withoutFields(FIELDS.inspection) });
		});
		task.set({ ...TASK, fields: THEIR_FIELDS });
		await expect(await canvas.findByLabelText('Letzte Prüfung')).toHaveValue(THEIR_DATE);
		open.set(false);
		await waitFor(async () => expect(canvas.queryByLabelText('Letzte Prüfung')).toBeNull());
		await expect(sent).not.toHaveBeenCalled();
	},
});
