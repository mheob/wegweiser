/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { applicationConfig } from '@storybook/angular-vite';
import { MAX_ATTACHMENT_BYTES } from '@wegweiser/shared';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { TaskAttachments } from '#/tasks/task-attachments';
import { TaskRouteState } from '#/tasks/task-route-state';
import { TaskSaves } from '#/tasks/task-saves';
import { exampleAttachment, exampleDetail } from '#/tasks/testing/example-task';
import {
	type AttachmentAnswers,
	exampleFile,
	provideAttachments,
} from '#/tasks/testing/fake-attachments-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const LONG = 'Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme';
const FILES = [
	exampleAttachment('a1', 'Angebot.pdf', { size: 1_572_864 }),
	exampleAttachment('a2', 'Rinne.jpg', {
		uploader: { active: false, id: 'bbbbbbbb-0000-4000-8000-000000000009', name: null },
	}),
];

/**
 * @param answers - How the requests are answered.
 * @returns The decorator with the providers of the block.
 */
function setup(answers: AttachmentAnswers = {}): ReturnType<typeof applicationConfig> {
	return applicationConfig({
		providers: [
			provideProjects(),
			provideAttachments(answers),
			provideFakeSession(BOARD_ME),
			TaskRouteState,
			TaskSaves,
		],
	});
}

/**
 * @param items - What a story looks for.
 * @returns The first of them.
 */
function first<T>(items: readonly T[]): T {
	const [item] = items;
	if (item === undefined) throw new Error('nothing found');
	return item;
}

/**
 * Chooses files as the dialog of the browser does.
 *
 * @param canvas - The story.
 * @param files - The files.
 */
async function choose(canvas: HTMLElement, ...files: File[]): Promise<void> {
	// Not `upload`: it skips a hidden field.
	await fireEvent.change(first([...canvas.querySelectorAll('input[type="file"]')]), {
		target: { files },
	});
}

const meta = preview.meta({
	args: { task: exampleDetail({ attachments: FILES }) },
	component: TaskAttachments,
	title: 'Tasks/Task attachments',
});

export const Writer = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getByRole('link', { name: 'Angebot.pdf' })).toBeVisible();
		await expect(canvas.getByText(t('audit.deletedPerson'))).toBeVisible();
		await expect(canvas.getAllByRole('button', { name: t('tasks.panel.delete') })).toHaveLength(2);
		await expect(canvas.getByRole('button', { name: t('tasks.attachments.add') })).toBeVisible();
	},
});

export const Uploading = meta.story({
	decorators: [setup({ hold: ['send'], sent: 0.42 })],
	async play({ canvas, canvasElement }) {
		await choose(canvasElement, exampleFile('Protokoll.docx'), exampleFile('Plan.png'));
		await expect(await canvas.findByRole('progressbar', { name: 'Protokoll.docx' })).toBeVisible();
		await expect(
			await canvas.findAllByText(t('tasks.attachments.sending', { percent: 42 })),
		).toHaveLength(2);
		const cancels = canvas.getAllByRole('button', { name: t('tasks.panel.deleteCancel') });
		await userEvent.click(first(cancels));
		await expect(canvas.getAllByRole('progressbar')).toHaveLength(1);
		await expect(canvas.getByRole('button', { name: t('tasks.attachments.add') })).toHaveFocus();
	},
});

export const Refused = meta.story({
	decorators: [setup({ refuse: { send: 'upload_failed' } })],
	async play({ canvas, canvasElement }) {
		await choose(
			canvasElement,
			exampleFile('Angebot.exe'),
			exampleFile('Leer.pdf', 0),
			exampleFile('Film.pdf', MAX_ATTACHMENT_BYTES + 1),
			exampleFile('Plan.png'),
		);
		await waitFor(async () => expect(canvas.getAllByRole('alert')).toHaveLength(4));
		await expect(first(canvas.getAllByRole('alert'))).toHaveTextContent(
			t('tasks.list.refused', { name: 'Angebot.exe', reason: t('tasks.attachments.type') }),
		);
		await expect(
			canvas.getAllByRole('button', { name: t('tasks.attachments.retry') }),
		).toHaveLength(1);
	},
});

export const FilesHeldOver = meta.story({
	decorators: [setup()],
	async play({ canvasElement }) {
		const section = first([...canvasElement.querySelectorAll('section')]);
		const dataTransfer = new DataTransfer();
		dataTransfer.items.add(exampleFile('Plan.png'));
		await fireEvent(section, new DragEvent('dragover', { bubbles: true, dataTransfer }));
		await waitFor(async () => expect(canvasElement.querySelector('.drop--over')).toBeVisible());
	},
});

export const Deleting = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		const deletes = canvas.getAllByRole('button', { name: t('tasks.panel.delete') });
		await userEvent.click(first(deletes));
		const dialog = within(await canvas.findByRole('dialog'));
		await expect(
			dialog.getByText(t('tasks.panel.deleteTitle', { name: 'Angebot.pdf' })),
		).toBeVisible();
		await userEvent.click(dialog.getByRole('button', { name: t('tasks.panel.delete') }));
		await waitFor(async () =>
			expect(canvas.getByRole('link', { name: 'Rinne.jpg' })).toHaveFocus(),
		);
	},
});

export const Reader = meta.story({
	args: { task: exampleDetail({ attachments: FILES, level: 'read' }) },
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.queryByRole('button')).toBeNull();
		await expect(canvas.getAllByRole('link')).toHaveLength(2);
	},
});

export const StorageOff = meta.story({
	args: { task: exampleDetail({ attachments: FILES, attachmentsEnabled: false }) },
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getByText(t('tasks.attachments.off'))).toBeVisible();
		await expect(canvas.queryByRole('link')).toBeNull();
	},
});

export const Empty = meta.story({
	args: { task: exampleDetail() },
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getByText(t('tasks.attachments.none'))).toBeVisible();
	},
});

export const LongNamesNarrow = meta.story({
	args: {
		task: exampleDetail({
			attachments: [
				exampleAttachment('a1', `${LONG}${LONG}.pdf`, {
					uploader: { active: true, id: BOARD_ME.id, name: `${LONG}${LONG}` },
				}),
			],
		}),
	},
	decorators: [setup({ hold: ['send'] })],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas, canvasElement }) {
		await choose(canvasElement, exampleFile(`${LONG}.pdf`));
		await expect(await canvas.findByRole('progressbar')).toBeVisible();
		await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
	},
});
