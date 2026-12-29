import { expect, fn, userEvent, within } from 'storybook/test';

import { EXAMPLE_PROJECT, SECTIONS } from '#/projects/testing/example-project';
import { DuplicateDialogComponent } from '#/tasks/duplicate-dialog';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	args: {
		// oxlint-disable-next-line typescript/strict-void-return -- Storybook binds the spy as output handler
		dismissed: fn(),
		name: 'Dachrinne reinigen',
		sections: EXAMPLE_PROJECT.sections,
		selected: SECTIONS.progress,
		// oxlint-disable-next-line typescript/strict-void-return -- Storybook binds the spy as output handler
		submitted: fn(),
	},
	component: DuplicateDialogComponent,
	title: 'Tasks/Duplicate dialog',
});

export const Choose = meta.story({
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		const section = dialog.getByLabelText(t('tasks.duplicate.section'));
		await expect(section).toHaveValue(SECTIONS.progress);
		await userEvent.selectOptions(section, SECTIONS.done);
		await userEvent.click(dialog.getByRole('button', { name: t('tasks.duplicate.confirm') }));
		await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(SECTIONS.done);
	},
});

export const Loading = meta.story({
	args: { sections: null },
	async play({ canvas }) {
		await expect(await canvas.findByRole('status')).toHaveTextContent(t('tasks.duplicate.loading'));
	},
});

export const WithProblem = meta.story({
	// The dialog shows the text it is given; the panel translates the refusal.
	args: { problem: 'The text the panel gives it.' },
	async play({ canvas }) {
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			'The text the panel gives it.',
		);
	},
});

export const LongNamesNarrow = meta.story({
	args: {
		name: 'Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme',
	},
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		const dialog = await canvas.findByRole('dialog');
		await expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);
	},
});
