import { applicationConfig } from '@storybook/angular-vite';
import { registerMaintenanceTexts, weeksOfYear } from '@wegweiser/shared';
import { expect, fn, userEvent } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideAttachments } from '#/files/testing/fake-attachments-api';
import { exampleWeekly } from '#/maintenance/testing/example-maintenance';
import { WeeklySectionComponent } from '#/maintenance/weekly-section';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const YEAR = 2026;
const WEEKS = weeksOfYear(YEAR);
const LAST = 13;
/** Week 52, the last one of its year. */
const LAST_OF_2025 = '2025-12-22';
const LAST_NUMBER = 52;
const MISSING = 9;
const ENTRY = exampleWeekly(YEAR);
/** It ended after week 13, so its year stays the same whenever the story runs. */
const ENDED = {
	...ENTRY,
	weekly: {
		marks: ENTRY.weekly?.marks ?? [],
		periods: [{ from: WEEKS[0] ?? '', to: WEEKS[LAST - 1] ?? '' }],
	},
};

const meta = preview.meta({
	args: {
		// oxlint-disable-next-line typescript/strict-void-return -- Storybook binds the spy as output handler
		action: fn(),
		entry: ENDED,
	},
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: WeeklySectionComponent,
	decorators: [
		applicationConfig({ providers: [provideAttachments({}), provideFakeSession(BOARD_ME)] }),
	],
	title: 'Maintenance/Weekly section',
});

const weeks = (text: string, count: number): string =>
	t('maintenance.weeks.numbers', { count, weeks: text });

const weekNamed = (number: number): RegExp => new RegExp(`^${weeks(String(number), 1)}\\b`, 'u');

/** Weeks with a defect and a dropped one. */
export const Filled = meta.story({
	async play({ canvas }) {
		await expect(canvas.getByRole('heading', { level: 4, name: weeks('10–12', 3) })).toBeVisible();
		await expect(canvas.getByText(/Das Licht im Aufzug flackert/u)).toBeVisible();
		await expect(canvas.getByText(/Die Anlage war außer Betrieb/u)).toBeVisible();
	},
});

/** An action takes the weeks it is for, and says when there is none. */
export const Actions = meta.story({
	async play({ args, canvas }) {
		const confirm = canvas.getByRole('button', { name: t('maintenance.weeks.confirm') });
		await userEvent.click(confirm);
		await expect(canvas.getByText(t('maintenance.weeks.chooseOpen'))).toBeVisible();
		await expect(args.action).not.toHaveBeenCalled();

		await userEvent.click(canvas.getByLabelText(weekNamed(LAST)));
		await userEvent.click(canvas.getByLabelText(weekNamed(MISSING)));
		await userEvent.click(confirm);
		await expect(args.action).toHaveBeenCalledExactlyOnceWith({
			action: 'confirm',
			weeks: [WEEKS[MISSING - 1], WEEKS[LAST - 1]],
		});
	},
});

/** Weeks of two years are chosen together: those the strip does not show are named, and can be cleared. */
export const TwoYears = meta.story({
	args: {
		entry: {
			...ENDED,
			weekly: {
				marks: ENDED.weekly.marks,
				periods: [{ from: LAST_OF_2025, to: WEEKS[LAST - 1] ?? '' }],
			},
		},
	},
	async play({ args, canvas }) {
		const year = canvas.getByRole('combobox', { name: t('maintenance.weeks.year') });
		await expect(year).toHaveValue('2025');
		await userEvent.click(canvas.getByLabelText(weekNamed(LAST_NUMBER)));
		await userEvent.selectOptions(year, String(YEAR));
		await userEvent.click(canvas.getByLabelText(weekNamed(LAST)));
		const both = [
			t('maintenance.history.week', { week: String(LAST_NUMBER), year: '2025' }),
			t('maintenance.history.week', { week: String(LAST), year: String(YEAR) }),
		].join(', ');
		await expect(
			canvas.getByText(t('maintenance.weeks.chosenWeeks', { count: 2, weeks: both })),
		).toBeVisible();
		await expect(canvas.getByRole('button', { name: t('maintenance.weeks.clear') })).toBeVisible();
		await userEvent.click(canvas.getByRole('button', { name: t('maintenance.weeks.confirm') }));
		await expect(args.action).toHaveBeenCalledExactlyOnceWith({
			action: 'confirm',
			weeks: [LAST_OF_2025, WEEKS[LAST - 1]],
		});
	},
});

export const NothingEntered = meta.story({
	args: {
		entry: { ...ENDED, confirmations: [], weekly: { marks: [], periods: ENDED.weekly.periods } },
	},
	async play({ canvas }) {
		await expect(
			canvas.queryByRole('heading', { name: t('maintenance.weeks.confirmations') }),
		).toBeNull();
		await expect(canvas.queryByRole('article')).toBeNull();
	},
});

/** An entry from before that had ended has no weeks until it is resumed. */
export const NoWeeks = meta.story({
	args: { entry: { ...ENDED, confirmations: [], weekly: { marks: [], periods: [] } } },
	async play({ canvas }) {
		await expect(canvas.getByText(t('maintenance.weeks.none'))).toBeVisible();
		await expect(canvas.queryByRole('checkbox')).toBeNull();
	},
});
