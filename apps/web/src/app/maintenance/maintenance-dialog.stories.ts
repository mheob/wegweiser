/* oxlint-disable max-statements -- a play function walks through one flow */
/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { applicationConfig } from '@storybook/angular-vite';
import { type ListedProvider, registerMaintenanceTexts } from '@wegweiser/shared';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import { MaintenanceDialogComponent } from '#/maintenance/maintenance-dialog';
import { exampleEntry, exampleWeekly } from '#/maintenance/testing/example-maintenance';
import { PEOPLE } from '#/maintenance/testing/fake-maintenance-api';
import { EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const MIN_TARGET_PX = 44;
const NARROW = { viewport: { isRotated: false, value: 'mobile1' } };
const PROVIDER: ListedProvider = EXAMPLE_PROVIDERS[0];
const ENTRY = exampleEntry(1, {
	announceDays: 14,
	interval: { count: 6, unit: 'month' },
	name: 'Wartung Aufzug 1',
	performer: 'provider',
	place: 'Aufzug 1',
	provider: { archived: false, company: PROVIDER.company, id: PROVIDER.id },
	responsible: [{ active: true, id: PEOPLE[0]?.id ?? '', name: PEOPLE[0]?.name ?? '' }],
});

const WEEKS_YEAR = 2026;
const WEEKLY = exampleWeekly(WEEKS_YEAR);

const meta = preview.meta({
	args: {
		// oxlint-disable-next-line typescript/strict-void-return -- Storybook binds the spies as output handlers
		dismissed: fn(),
		entry: null,
		// oxlint-disable-next-line typescript/strict-void-return -- as above
		latestWanted: fn(),
		people: PEOPLE,
		places: ['Aufzug 1', 'Dach'],
		providers: EXAMPLE_PROVIDERS,
		// oxlint-disable-next-line typescript/strict-void-return -- as above
		submitted: fn(),
	},
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: MaintenanceDialogComponent,
	decorators: [applicationConfig({ providers: [] })],
	title: 'Maintenance/Maintenance dialog',
});

export const Create = meta.story({
	async play({ args, canvas }) {
		const dialog = within(
			await canvas.findByRole('dialog', { name: t('maintenance.form.createTitle') }),
		);
		const name = dialog.getByRole('textbox', { name: t('maintenance.form.name') });
		await expect(name).toHaveFocus();
		await userEvent.type(name, ' Sichtprüfung Gelände ');
		await userEvent.type(
			dialog.getByRole('combobox', { name: t('maintenance.form.place') }),
			'Außenanlage',
		);

		// The kind presets the report while the person has not touched it.
		const report = dialog.getByRole('checkbox', { name: t('maintenance.form.report') });
		await expect(report).toBeChecked();
		const kind = dialog.getByRole('combobox', { name: t('maintenance.form.kind') });
		await userEvent.selectOptions(kind, 'own_check');
		await expect(report).not.toBeChecked();
		await userEvent.click(report);
		await userEvent.selectOptions(kind, 'inspection');
		await userEvent.selectOptions(kind, 'own_check');
		await expect(report).toBeChecked();

		await userEvent.selectOptions(
			dialog.getByRole('combobox', { name: t('maintenance.form.performer') }),
			'house_staff',
		);
		await expect(
			dialog.queryByRole('combobox', { name: t('maintenance.form.provider') }),
		).toBeNull();

		const unit = dialog.getByRole('combobox', { name: t('maintenance.form.unit') });
		await userEvent.selectOptions(unit, 'week');
		const count = dialog.getByRole('textbox', { name: t('maintenance.form.count') });
		await userEvent.clear(count);
		await userEvent.type(count, '2');

		await expect(dialog.getByText(t('maintenance.form.responsibleNone'))).toBeVisible();
		await userEvent.click(dialog.getByRole('checkbox', { name: 'Özlem Muster' }));
		await expect(dialog.queryByText(t('maintenance.form.responsibleNone'))).toBeNull();

		await userEvent.type(dialog.getByLabelText(t('maintenance.form.due')), '2027-03-31');
		await userEvent.click(dialog.getByRole('button', { name: t('maintenance.form.create') }));
		await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
			due: '2027-03-31',
			input: {
				announceDays: null,
				interval: { count: 2, unit: 'week' },
				kind: 'own_check',
				name: 'Sichtprüfung Gelände',
				note: null,
				performer: 'house_staff',
				place: 'Außenanlage',
				providerId: null,
				reportExpected: true,
				responsibleIds: [PEOPLE[1]?.id],
			},
		});
	},
});

/** Every week: a first week instead of a date, and neither a report nor an outage. */
export const Weekly = meta.story({
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.type(
			dialog.getByRole('textbox', { name: t('maintenance.form.name') }),
			'Kontrolle Aufzug 1',
		);
		await userEvent.type(
			dialog.getByRole('combobox', { name: t('maintenance.form.place') }),
			'Aufzug 1',
		);
		await userEvent.selectOptions(
			dialog.getByRole('combobox', { name: t('maintenance.form.performer') }),
			'house_staff',
		);
		await userEvent.selectOptions(
			dialog.getByRole('combobox', { name: t('maintenance.form.unit') }),
			'weekly',
		);

		await expect(dialog.queryByRole('checkbox', { name: t('maintenance.form.report') })).toBeNull();
		await expect(dialog.queryByRole('checkbox', { name: t('maintenance.form.outage') })).toBeNull();
		const first = dialog.getByLabelText(t('maintenance.form.firstWeek'));
		await expect(first).toHaveAccessibleDescription(t('maintenance.form.firstWeekHint'));
		await userEvent.type(first, '2027-01-06');
		await userEvent.click(dialog.getByRole('button', { name: t('maintenance.form.create') }));
		await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
			due: '2027-01-06',
			input: {
				announceDays: null,
				interval: { count: 1, unit: 'week' },
				kind: 'maintenance',
				name: 'Kontrolle Aufzug 1',
				note: null,
				performer: 'house_staff',
				place: 'Aufzug 1',
				providerId: null,
				reportExpected: false,
				responsibleIds: [],
			},
		});
	},
});

/** An entry that is weekly stays so, and the form says why. */
export const EditWeekly = meta.story({
	args: { entry: WEEKLY },
	async play({ canvas }) {
		const unit = canvas.getByRole('combobox', { name: t('maintenance.form.unit') });
		await expect(unit).toHaveValue('weekly');
		await expect(within(unit).getAllByRole('option')).toHaveLength(1);
		await expect(unit).toHaveAccessibleDescription(t('maintenance.form.rhythmFixed'));
	},
});

export const Edit = meta.story({
	args: { entry: ENTRY },
	async play({ args, canvas }) {
		const dialog = within(
			await canvas.findByRole('dialog', { name: t('maintenance.form.editTitle') }),
		);
		await expect(dialog.getByRole('textbox', { name: t('maintenance.form.name') })).toHaveValue(
			'Wartung Aufzug 1',
		);
		await expect(dialog.getByRole('textbox', { name: t('maintenance.form.count') })).toHaveValue(
			'6',
		);
		await expect(
			dialog.getByRole('textbox', { name: t('maintenance.form.announceDays') }),
		).toHaveValue('14');
		await expect(dialog.queryByLabelText(t('maintenance.form.due'))).toBeNull();
		// Nothing changed, so nothing is asked.
		await userEvent.click(dialog.getByRole('button', { name: t('maintenance.form.cancel') }));
		await waitFor(async () => expect(args.dismissed).toHaveBeenCalledOnce());
	},
});

export const Errors = meta.story({
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.click(dialog.getByRole('button', { name: t('maintenance.form.create') }));
		const name = dialog.getByRole('textbox', { name: t('maintenance.form.name') });
		await waitFor(async () => expect(name).toHaveFocus());
		await expect(name).toHaveAccessibleDescription(t('maintenance.form.nameError'));
		await expect(dialog.getByText(t('maintenance.form.placeError'))).toBeInTheDocument();
		await expect(dialog.getByText(t('maintenance.form.providerError'))).toBeInTheDocument();
		await expect(dialog.getByText(t('maintenance.form.dueError'))).toBeInTheDocument();
		await expect(args.submitted).not.toHaveBeenCalled();
	},
});

/** Someone else saved in the meantime: the values stay until the person wants the other state. */
export const Conflict = meta.story({
	args: { entry: ENTRY, problem: 'maintenance_changed' },
	async play({ args, canvas }) {
		const form = within(await canvas.findByRole('dialog'));
		await expect(form.getByRole('alert')).toHaveTextContent(t('maintenance.form.changed'));
		const name = form.getByRole('textbox', { name: t('maintenance.form.name') });
		await userEvent.type(name, ' neu');
		await userEvent.click(form.getByRole('button', { name: t('maintenance.form.latest') }));
		const question = await canvas.findByRole('dialog', { name: t('maintenance.form.latestTitle') });
		await expect(args.latestWanted).not.toHaveBeenCalled();
		await userEvent.click(
			within(question).getByRole('button', { name: t('maintenance.form.latest') }),
		);
		await waitFor(async () => expect(args.latestWanted).toHaveBeenCalledOnce());
		await expect(name).toHaveValue('Wartung Aufzug 1 neu');
	},
});

export const AsksBeforeDiscarding = meta.story({
	args: { entry: ENTRY },
	async play({ args, canvas }) {
		const form = within(await canvas.findByRole('dialog'));
		const name = form.getByRole('textbox', { name: t('maintenance.form.name') });
		await userEvent.type(name, '!');
		await userEvent.keyboard('{Escape}');
		const keep = await canvas.findByRole('button', { name: t('maintenance.form.keep') });
		await waitFor(async () => expect(keep).toHaveFocus());
		await userEvent.click(keep);
		await waitFor(async () => expect(keep).not.toBeInTheDocument());
		await expect(name).toHaveFocus();
		await expect(args.dismissed).not.toHaveBeenCalled();
	},
});

/** A phone: the fields scroll, the two buttons stay, and nothing is cut off. */
export const Narrow = meta.story({
	args: { entry: ENTRY },
	globals: NARROW,
	async play({ canvas }) {
		const element = await canvas.findByRole('dialog');
		const dialog = within(element);
		const body = element.querySelector('.provider-form__body');
		// The note editor arrives a moment later, and the layout settles with it.
		await waitFor(async () =>
			expect(body?.scrollWidth).toBeLessThanOrEqual(body?.clientWidth ?? 0),
		);
		await expect(body?.scrollHeight).toBeGreaterThan(body?.clientHeight ?? 0);
		const save = dialog.getByRole('button', { name: t('maintenance.form.save') });
		await expect(save.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
		const heights = [
			...element.querySelectorAll('select, input:not([type="checkbox"]), label.wg-check'),
		].map((control) => control.getBoundingClientRect().height);
		await expect(Math.min(...heights)).toBeGreaterThanOrEqual(MIN_TARGET_PX);
	},
});
