/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { expect, fireEvent, userEvent, within } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { FileList } from '#/files/file-list';
import {
	type AttachmentAnswers,
	exampleFile,
	provideAttachments,
} from '#/files/testing/fake-attachments-api';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { exampleAttachment } from '#/tasks/testing/example-task';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const LONG = 'Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme';

/**
 * @param answers - How the requests are answered.
 * @returns The decorator with the providers of the list.
 */
function setup(answers: AttachmentAnswers = {}): ReturnType<typeof applicationConfig> {
	return applicationConfig({
		providers: [provideProjects(), provideAttachments(answers), provideFakeSession(BOARD_ME)],
	});
}

/**
 * Chooses a file as the dialog of the browser does.
 *
 * @param canvas - The story.
 * @param file - The file.
 */
async function choose(canvas: HTMLElement, file: File): Promise<void> {
	const input = canvas.querySelector('input[type="file"]');
	if (input === null) throw new Error('nothing found');
	// Not `upload`: it skips a hidden field.
	await fireEvent.change(input, { target: { files: [file] } });
}

// Of an execution: the stories of a task are those of `TaskAttachments`.
const meta = preview.meta({
	args: {
		enabled: true,
		files: [exampleAttachment('a1', 'Bericht.pdf', { size: 1_572_864 })],
		headingLevel: null,
		owner: { id: 'd1', kind: 'maintenance' },
		ownerName: 'Aufzug warten',
		refusal: null,
		within: null,
	},
	component: FileList,
	title: 'Files/File list',
});

export const Filled = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getByRole('link', { name: 'Bericht.pdf' })).toHaveAttribute(
			'href',
			'/api/maintenance/files/a1/file',
		);
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.panel.delete') }));
		const dialog = within(await canvas.findByRole('dialog'));
		await expect(
			dialog.getByText(t('tasks.panel.deleteTitle', { name: 'Bericht.pdf' })),
		).toBeVisible();
	},
});

export const Empty = meta.story({
	args: { files: [] },
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getByText(t('tasks.attachments.none'))).toBeVisible();
		await expect(canvas.getByRole('button', { name: t('tasks.attachments.add') })).toBeVisible();
	},
});

export const ReadOnly = meta.story({
	args: { refusal: 'forbidden' },
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getByRole('link', { name: 'Bericht.pdf' })).toBeVisible();
		await expect(canvas.queryByRole('button')).toBeNull();
	},
});

export const SwitchedOff = meta.story({
	args: { enabled: false },
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getByText(t('tasks.attachments.off'))).toBeVisible();
		await expect(canvas.queryByRole('link')).toBeNull();
		await expect(canvas.queryByRole('button', { name: t('tasks.attachments.add') })).toBeNull();
	},
});

export const DateChanged = meta.story({
	decorators: [setup({ refuse: { announce: 'maintenance_date_closed' } })],
	async play({ canvas, canvasElement }) {
		await choose(canvasElement, exampleFile('Plan.png'));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			t('maintenance.files.changed'),
		);
	},
});

/** As in the log of an entry. */
export const TwoExecutions = meta.story({
	decorators: [setup(), moduleMetadata({ imports: [FileList] })],
	async play({ canvas }) {
		await expect(canvas.getAllByRole('button', { name: t('tasks.attachments.add') })).toHaveLength(
			2,
		);
	},
	render: (args) => ({
		props: { ...args, other: { id: 'd2', kind: 'maintenance' } },
		template: `
			<h2 id="spring">08.01.2027</h2>
			<app-file-list within="spring" [owner]="owner" [ownerName]="ownerName" [files]="files" [refusal]="refusal" [enabled]="enabled" />
			<h2 id="autumn">08.07.2027</h2>
			<app-file-list within="autumn" [owner]="other" [ownerName]="ownerName" [files]="[]" [refusal]="refusal" [enabled]="enabled" />
		`,
	}),
});

export const LongNameNarrow = meta.story({
	args: { files: [exampleAttachment('a1', `${LONG}${LONG}.pdf`)] },
	decorators: [setup()],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas, canvasElement }) {
		await expect(canvas.getByRole('link')).toBeVisible();
		await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
	},
});
