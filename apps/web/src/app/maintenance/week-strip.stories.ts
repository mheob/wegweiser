/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { applicationConfig } from '@storybook/angular-vite';
import { registerMaintenanceTexts } from '@wegweiser/shared';
import { expect, fn, userEvent, within } from 'storybook/test';

import { exampleWeekly } from '#/maintenance/testing/example-maintenance';
import { WeekStripComponent } from '#/maintenance/week-strip';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const YEAR = 2027;
const WEEKS = 52;
const CHOSEN = 13;
const MISSING = 9;
/** The week after the running one. */
const NEXT = 17;
/** A Tuesday in week 16. */
const TODAY = '2027-04-20';
const LOG = exampleWeekly(YEAR).weekly;

const meta = preview.meta({
	args: {
		chosen: new Set(['2027-03-29']),
		log: { marks: LOG?.marks ?? [], periods: [{ from: '2027-01-11', to: null }] },
		today: TODAY,
		// oxlint-disable-next-line typescript/strict-void-return -- Storybook binds the spy as output handler
		toggled: fn(),
		year: YEAR,
	},
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: WeekStripComponent,
	decorators: [applicationConfig({ providers: [] })],
	title: 'Maintenance/Week strip',
});

const name = (week: number, state: Parameters<typeof t>[0]): string =>
	`${t('maintenance.weeks.numbers', { count: 1, weeks: String(week) })} ${t(state)}`;

async function expectChipsInside(root: HTMLElement): Promise<void> {
	const outside = [...root.querySelectorAll('.wg-chip')].filter((chip) => {
		const cell = chip.closest('label')?.getBoundingClientRect();
		return chip.getBoundingClientRect().right >= (cell?.right ?? 0);
	});
	await expect(outside).toHaveLength(0);
}

/** Every state, each with icon and word; weeks to come cannot be chosen. */
export const AllStates = meta.story({
	async play({ canvas, canvasElement }) {
		const legend = t('maintenance.weeks.legend', { year: String(YEAR) });
		const group = within(canvas.getByRole('group', { name: legend }));
		await expect(group.getAllByRole('checkbox')).toHaveLength(WEEKS);
		await expect(
			group.getByRole('checkbox', { name: name(3, 'maintenance.weeks.stateDefect') }),
		).toBeEnabled();
		await expect(
			group.getByRole('checkbox', { name: name(4, 'maintenance.weeks.stateDropped') }),
		).toBeEnabled();
		await expect(
			group.getByRole('checkbox', { name: name(CHOSEN, 'maintenance.weeks.pending') }),
		).toBeChecked();
		await expect(
			group.getByRole('checkbox', { name: name(NEXT, 'maintenance.weeks.ahead') }),
		).toBeDisabled();

		await expectChipsInside(canvasElement);
	},
});

/** A week is ticked with the keyboard. */
export const Toggle = meta.story({
	async play({ args, canvas }) {
		canvas.getByRole('checkbox', { name: name(MISSING, 'maintenance.weeks.stateMissing') }).focus();
		await userEvent.keyboard(' ');
		await expect(args.toggled).toHaveBeenCalledExactlyOnceWith('2027-03-01');
	},
});

/** The weeks before the first one do not count. */
export const BeforeTheStart = meta.story({
	args: { chosen: new Set(), log: { marks: [], periods: [{ from: '2027-03-01', to: null }] } },
	async play({ canvas }) {
		await expect(
			canvas.getByRole('checkbox', { name: name(8, 'maintenance.weeks.inactive') }),
		).toBeDisabled();
	},
});

/** A phone: two weeks side by side, and every state stays in its cell. */
export const Narrow = meta.story({
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas, canvasElement }) {
		await expectChipsInside(canvasElement);
		const [first, second] = canvas
			.getAllByRole('checkbox')
			.map((week) => week.closest('label')?.getBoundingClientRect().top);
		await expect(first).toBe(second);
	},
});
