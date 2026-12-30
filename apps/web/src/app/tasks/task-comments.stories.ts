/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { applicationConfig } from '@storybook/angular-vite';
import { MAX_RICH_TEXT_LENGTH } from '@wegweiser/shared';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { TaskComments } from '#/tasks/task-comments';
import { TaskRouteState } from '#/tasks/task-route-state';
import { TaskSaves } from '#/tasks/task-saves';
import { exampleComment, exampleDetail } from '#/tasks/testing/example-task';
import { provideTasks, type TasksAnswers } from '#/tasks/testing/fake-tasks-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const LONG = 'Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme';
const COMMENTS = [
	exampleComment('c1', 'Der Gärtner kommt am Montag.'),
	exampleComment('c2', 'Danke.', {
		author: { active: false, id: 'bbbbbbbb-0000-4000-8000-000000000009', name: null },
		editedAt: '2027-01-09T10:00:00.000Z',
	}),
];

/**
 * @param answers - How changes are answered.
 * @returns The decorator with the providers of the block.
 */
function setup(answers: TasksAnswers = {}): ReturnType<typeof applicationConfig> {
	return applicationConfig({
		providers: [
			provideProjects(),
			provideTasks(answers),
			provideFakeSession(BOARD_ME),
			TaskRouteState,
			TaskSaves,
		],
	});
}

const meta = preview.meta({
	args: { task: exampleDetail({ comments: COMMENTS }) },
	component: TaskComments,
	title: 'Tasks/Task comments',
});

export const Manager = meta.story({
	args: { task: exampleDetail({ comments: COMMENTS, level: 'manage' }) },
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getByText(t('tasks.comments.edited'))).toBeVisible();
		await expect(canvas.getByText(t('audit.deletedPerson'))).toBeVisible();
		await expect(
			await canvas.findByRole('textbox', { name: t('tasks.comments.new') }),
		).toBeVisible();
		await expect(canvas.getAllByRole('button', { name: t('tasks.panel.delete') })).toHaveLength(2);
		await expect(canvas.getByRole('button', { name: t('tasks.comments.send') })).toHaveAttribute(
			'aria-disabled',
			'true',
		);
	},
});

export const Sending = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		const box = await canvas.findByRole('textbox', { name: t('tasks.comments.new') });
		await userEvent.click(box);
		await userEvent.keyboard('Neu');
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.comments.send') }));
		await waitFor(async () =>
			expect(canvas.getByRole('textbox', { name: t('tasks.comments.new') })).toHaveTextContent(''),
		);
		await expect(canvas.queryByText('Neu')).not.toBeInTheDocument();
	},
});

export const Refused = meta.story({
	decorators: [setup({ refuse: 'request_failed' })],
	async play({ canvas }) {
		const box = await canvas.findByRole('textbox', { name: t('tasks.comments.new') });
		await userEvent.click(box);
		await userEvent.keyboard('Neu');
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.comments.send') }));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('projects.problem.other'));
		await waitFor(async () =>
			expect(canvas.getByRole('textbox', { name: t('tasks.comments.new') })).toHaveTextContent(
				'Neu',
			),
		);
	},
});

export const TooLong = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		const box = await canvas.findByRole('textbox', { name: t('tasks.comments.new') });
		await userEvent.click(box);
		await userEvent.paste('a'.repeat(MAX_RICH_TEXT_LENGTH + 1));
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.comments.send') }));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('tasks.panel.textTooLong'));
		await expect(box).toHaveAttribute('aria-invalid', 'true');
	},
});

export const Editing = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.comments.edit') }));
		const box = await canvas.findByRole('textbox', { name: t('tasks.comments.editLabel') });
		await waitFor(async () => expect(box).toHaveFocus());
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.panel.deleteCancel') }));
		await waitFor(async () =>
			expect(canvas.getByRole('button', { name: t('tasks.comments.edit') })).toHaveFocus(),
		);
	},
});

export const Deleting = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.panel.delete') }));
		const dialog = within(await canvas.findByRole('dialog'));
		await expect(dialog.getByText(t('tasks.comments.deleteTitle'))).toBeVisible();
		await userEvent.click(dialog.getByRole('button', { name: t('tasks.panel.delete') }));
		await waitFor(async () =>
			expect(canvas.getByRole('heading', { name: t('tasks.comments.heading') })).toHaveFocus(),
		);
	},
});

export const Reader = meta.story({
	args: { task: exampleDetail({ comments: COMMENTS, level: 'read' }) },
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.queryByRole('button')).toBeNull();
		await expect(canvas.getByText('Danke.')).toBeVisible();
	},
});

export const Empty = meta.story({
	args: { task: exampleDetail() },
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getByText(t('tasks.comments.none'))).toBeVisible();
	},
});

export const LongNamesNarrow = meta.story({
	args: {
		task: exampleDetail({
			comments: [
				exampleComment('c1', `${LONG}${LONG} https://example.org/${LONG}`, {
					author: { active: true, id: BOARD_ME.id, name: `${LONG}${LONG}` },
				}),
			],
		}),
	},
	decorators: [setup()],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas, canvasElement }) {
		await canvas.findByRole('textbox', { name: t('tasks.comments.new') });
		await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
	},
});
