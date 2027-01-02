/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { applicationConfig } from '@storybook/angular-vite';
import { registerMaintenanceTexts, weeksOfYear } from '@wegweiser/shared';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import { exampleFile } from '#/files/testing/fake-attachments-api';
import { ConfirmWeeksDialogComponent } from '#/maintenance/confirm-weeks-dialog';
import { exampleWeekly } from '#/maintenance/testing/example-maintenance';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const YEAR = 2026;
const NARROW = { viewport: { isRotated: false, value: 'mobile1' } };
const FIRST = 12;
/** The weeks 13 to 16. */
const WEEKS = weeksOfYear(YEAR).slice(FIRST, FIRST + 4);
const [ONE = '', TWO = '', THREE = '', FOUR = ''] = WEEKS;

const meta = preview.meta({
	args: {
		// oxlint-disable-next-line typescript/strict-void-return -- Storybook binds the spies as output handlers
		dismissed: fn(),
		entry: exampleWeekly(YEAR),
		// oxlint-disable-next-line typescript/strict-void-return -- as above
		submitted: fn(),
		weeks: WEEKS,
	},
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: ConfirmWeeksDialogComponent,
	decorators: [applicationConfig({ providers: [] })],
	title: 'Maintenance/Confirm weeks dialog',
});

const choose = async (dialog: HTMLElement, name: string): Promise<void> => {
	const chooser = dialog.querySelector<HTMLInputElement>('input[type="file"]');
	if (chooser === null) throw new Error('no choice of files');
	await userEvent.upload(chooser, exampleFile(name));
};

/** A defect needs a note. */
export const DefectNeedsNote = meta.story({
	async play({ args, canvas }) {
		const element = await canvas.findByRole('dialog');
		const dialog = within(element);
		const week = within(dialog.getAllByRole('group').at(1) ?? element);
		await userEvent.click(week.getByRole('checkbox'));
		await userEvent.click(dialog.getByRole('button', { name: t('maintenance.weeks.confirm') }));
		const note = week.getByRole('textbox');
		await waitFor(async () => expect(note).toHaveFocus());
		await expect(note).toHaveAccessibleDescription(
			t('maintenance.weeks.defectNoteError', { max: '2000' }),
		);
		await expect(args.submitted).not.toHaveBeenCalled();
	},
});

/** One week with a defect, and a photo for all of them. */
export const WithDefectAndPhoto = meta.story({
	async play({ args, canvas }) {
		const element = await canvas.findByRole('dialog');
		const dialog = within(element);
		const week = within(dialog.getAllByRole('group').at(1) ?? element);
		await userEvent.click(week.getByRole('checkbox'));
		await userEvent.type(week.getByRole('textbox'), 'Licht defekt');
		await choose(element, 'Liste.jpg');
		await userEvent.click(dialog.getByRole('button', { name: t('maintenance.weeks.confirm') }));
		await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
			files: [expect.objectContaining({ name: 'Liste.jpg' })],
			weeks: [
				{ note: null, result: 'no_findings', week: ONE },
				{ note: 'Licht defekt', result: 'defect', week: TWO },
				{ note: null, result: 'no_findings', week: THREE },
				{ note: null, result: 'no_findings', week: FOUR },
			],
		});
	},
});

/** A chosen photo can be taken away again, and a wrong file is refused at once. */
export const Photo = meta.story({
	async play({ canvas }) {
		const element = await canvas.findByRole('dialog');
		const dialog = within(element);
		await choose(element, 'Liste.jpg');
		await choose(element, 'Liste.exe');
		await expect(dialog.getByRole('alert')).toHaveTextContent(t('tasks.attachments.type'));
		await userEvent.click(dialog.getByRole('button', { name: t('tasks.attachments.remove') }));
		await expect(dialog.queryByText('Liste.jpg')).toBeNull();
		await expect(
			dialog.getByRole('button', { name: t('maintenance.weeks.photoAdd') }),
		).toHaveFocus();
	},
});

/** Someone else entered one of the weeks: it is left out. */
export const Conflict = meta.story({
	args: { problem: 'maintenance.dialog.changed', weeks: weeksOfYear(YEAR).slice(7, 9) },
	async play({ canvas }) {
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('maintenance.dialog.changed'));
		await expect(canvas.getByText(t('maintenance.weeks.taken'))).toBeVisible();
		await expect(canvas.getAllByRole('checkbox')).toHaveLength(1);
	},
});

export const WithoutStorage = meta.story({
	args: { entry: { ...exampleWeekly(YEAR), filesEnabled: false } },
	async play({ canvas }) {
		await expect(canvas.getByText(t('tasks.attachments.off'))).toBeInTheDocument();
		await expect(
			canvas.queryByRole('button', { name: t('maintenance.weeks.photoAdd') }),
		).toBeNull();
	},
});

/** A phone: the weeks scroll, the two buttons stay, and nothing is cut off. */
export const Narrow = meta.story({
	globals: NARROW,
	async play({ canvas }) {
		const element = await canvas.findByRole('dialog');
		await choose(element, `${'Kontrollliste'.repeat(6)}.jpg`);
		const body = element.querySelector('.provider-form__body');
		await waitFor(async () =>
			expect(body?.scrollWidth).toBeLessThanOrEqual(body?.clientWidth ?? 0),
		);
		const confirm = within(element).getByRole('button', { name: t('maintenance.weeks.confirm') });
		await expect(confirm.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
	},
});
