/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { MAX_RICH_TEXT_LENGTH, plainTextToRichText } from '@wegweiser/shared';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { TASK_FIELDS } from '#/fields/testing/example-task-fields';
import { provideFields } from '#/fields/testing/fake-fields-api';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { provideProviders } from '#/providers/testing/fake-providers-api';
import { TaskPanelComponent } from '#/tasks/task-panel';
import { TaskRouteState } from '#/tasks/task-route-state';
import { ERIKA, exampleDetail } from '#/tasks/testing/example-task';
import { provideAttachments } from '#/tasks/testing/fake-attachments-api';
import { provideTasks, type TasksAnswers } from '#/tasks/testing/fake-tasks-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** As long as a description may be. */
const FULL = 'a'.repeat(MAX_RICH_TEXT_LENGTH);
const LONG = 'Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme';

/** A task with a field of each type, and the changes of its amount. */
const WITH_FIELDS = {
	amountHistory: [
		{
			actor: ERIKA,
			after: 98_000,
			at: '2027-01-05T09:30:00.000Z',
			before: null,
			field: 'Kosten',
			id: '1',
		},
		{
			actor: ERIKA,
			after: 123_456,
			at: '2027-01-09T09:30:00.000Z',
			before: 98_000,
			field: 'Kosten',
			id: '2',
		},
	],
	fields: [...TASK_FIELDS],
};

/**
 * @param answers - How changes are answered.
 * @returns The decorator with the providers of the panel.
 */
function setup(answers: TasksAnswers = {}): ReturnType<typeof applicationConfig> {
	return applicationConfig({
		providers: [
			provideProjects(),
			provideFields(),
			provideProviders(),
			provideTasks(answers),
			provideAttachments(),
			provideFakeSession(BOARD_ME),
			provideRouter([]),
			TaskRouteState,
		],
	});
}

const meta = preview.meta({
	args: { task: exampleDetail() },
	component: TaskPanelComponent,
	title: 'Tasks/Task panel',
});

export const Writer = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getByLabelText(t('tasks.panel.name'))).toHaveValue('Dachrinne reinigen');
		const description = await canvas.findByRole('textbox', {
			name: t('tasks.panel.description'),
		});
		await expect(description).toHaveTextContent('Vor dem Winter.');
		await expect(canvas.getByRole('link', { name: 'https://example.org/angebot' })).toBeVisible();
		await expect(canvas.getByRole('button', { name: t('tasks.panel.delete') })).toBeVisible();
	},
});

export const RefusedSave = meta.story({
	decorators: [setup({ refuse: 'request_failed' })],
	async play({ canvas }) {
		const name = canvas.getByLabelText(t('tasks.panel.name'));
		await userEvent.clear(name);
		await userEvent.type(name, 'Rinne');
		await userEvent.tab();
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('projects.problem.other'));
		await expect(name).toHaveValue('Rinne');
		await expect(canvas.getByLabelText(t('tasks.column.due'))).toHaveFocus();
	},
});

export const RefusedDescription = meta.story({
	decorators: [setup({ refuse: 'request_failed' })],
	async play({ canvas }) {
		const description = await canvas.findByRole('textbox', {
			name: t('tasks.panel.description'),
		});
		await userEvent.click(description);
		await userEvent.keyboard('Neu');
		await userEvent.click(canvas.getByLabelText(t('tasks.panel.name')));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('projects.problem.other'));
		await expect(description).toHaveTextContent('Neu');
		await expect(description).toHaveAccessibleDescription(t('projects.problem.other'));
	},
});

export const DescriptionTooLong = meta.story({
	args: { task: exampleDetail({ description: plainTextToRichText(FULL) }) },
	decorators: [setup()],
	async play({ canvas }) {
		const description = await canvas.findByRole('textbox', {
			name: t('tasks.panel.description'),
		});
		await userEvent.click(description);
		await userEvent.keyboard('b');
		await userEvent.click(canvas.getByLabelText(t('tasks.panel.name')));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('tasks.panel.textTooLong'));
		await expect(description).toHaveAttribute('aria-invalid', 'true');
	},
});

export const Delete = meta.story({
	decorators: [setup({ refuse: 'forbidden' })],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.panel.delete') }));
		await expect(canvas.getByText(t('tasks.panel.deleteText'))).toBeVisible();
		const dialog = within(canvas.getByRole('dialog'));
		await userEvent.click(dialog.getByRole('button', { name: t('tasks.panel.delete') }));
		await waitFor(async () =>
			expect(canvas.getByRole('alert')).toHaveTextContent(t('projects.problem.forbidden')),
		);
	},
});

export const DuplicateRefused = meta.story({
	decorators: [setup({ refuse: 'forbidden' })],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.duplicate.action') }));
		const dialog = within(canvas.getByRole('dialog'));
		await userEvent.click(dialog.getByRole('button', { name: t('tasks.duplicate.confirm') }));
		await expect(await dialog.findByRole('alert')).toHaveTextContent(
			t('projects.problem.forbidden'),
		);
	},
});

export const Reader = meta.story({
	args: { task: exampleDetail({ level: 'read' }) },
	decorators: [setup()],
	async play({ canvas, canvasElement }) {
		await expect(
			canvasElement.querySelectorAll('input:not([hidden]), select, textarea'),
		).toHaveLength(0);
		await expect(canvas.getByText('Laub entfernen')).toBeVisible();
		await expect(canvas.queryByRole('textbox')).not.toBeInTheDocument();
		await expect(canvas.getByRole('link', { name: 'https://example.org/angebot' })).toBeVisible();
	},
});

export const CustomFields = meta.story({
	args: { task: exampleDetail(WITH_FIELDS) },
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getByLabelText('Aktenzeichen')).toHaveValue('AZ 12/2027');
		const history = within(canvas.getByRole('region', { name: t('tasks.panel.history') }));
		await expect(history.getAllByText(/Kosten/u)).toHaveLength(2);
	},
});

export const CustomFieldsReader = meta.story({
	args: { task: exampleDetail({ ...WITH_FIELDS, level: 'read' }) },
	decorators: [setup()],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas, canvasElement }) {
		await expect(canvas.getByText('AZ 12/2027')).toBeVisible();
		await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
	},
});

export const LongNamesNarrow = meta.story({
	args: {
		task: exampleDetail({
			description: plainTextToRichText(`${LONG}${LONG} https://example.org/${LONG}`),
			name: `${LONG}${LONG}`,
		}),
	},
	decorators: [setup()],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas, canvasElement }) {
		await canvas.findByRole('textbox', { name: t('tasks.panel.description') });
		await expect(canvas.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
	},
});
