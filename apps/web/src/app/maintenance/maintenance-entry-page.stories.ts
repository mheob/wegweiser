/* oxlint-disable max-statements -- a play function walks through one flow */
/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import {
	addDays,
	type MaintenanceDetail,
	registerMaintenanceTexts,
	weeksOfYear,
} from '@wegweiser/shared';
import { of } from 'rxjs';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { exampleFile, provideAttachments } from '#/files/testing/fake-attachments-api';
import { MaintenanceEntryPage } from '#/maintenance/maintenance-entry-page';
import {
	doneDate,
	exampleDate,
	exampleDetail,
	exampleLogged,
	exampleWeekly,
} from '#/maintenance/testing/example-maintenance';
import { provideMaintenanceEntry } from '#/maintenance/testing/fake-maintenance-api';
import { provideProviders } from '#/providers/testing/fake-providers-api';
import { todayInBerlin } from '#/tasks/due-date';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** Days from today to the examples. */
const DAYS_AHEAD = 40;
const NEXT_YEAR = 400;
const LOG_LENGTH = 12;
const FIRST_NUMBER = 10;
const LAST_YEAR = 2026;
const MIN_TARGET_PX = 44;
const NARROW = { viewport: { isRotated: false, value: 'mobile1' } };
const LOGGED = exampleLogged();
const TODAY = todayInBerlin(new Date());
const [OPEN, DONE] = [
	exampleDate(1, { due: addDays(TODAY, DAYS_AHEAD) }),
	doneDate(3, '2026-11-02'),
];
const SIMPLE = exampleDetail({ dates: [OPEN, DONE] });

function setup(
	detail: MaintenanceDetail,
	changes: Parameters<typeof provideMaintenanceEntry>[1] = {},
	files: Parameters<typeof provideAttachments>[0] = {},
): ApplicationConfig {
	return {
		providers: [
			provideMaintenanceEntry(detail, changes),
			provideProviders(),
			provideAttachments(files),
			provideFakeSession(BOARD_ME),
			provideRouter([]),
			{
				provide: ActivatedRoute,
				useValue: { paramMap: of(convertToParamMap({ id: detail.id })) },
			},
		],
	};
}

const LATE = exampleDate(1, { due: '2026-03-31' });
const OVERDUE = exampleDetail({ dates: [LATE] });
const ENDED = exampleDetail({ dates: [DONE], endedAt: '2027-01-02T10:00:00.000Z' });
const NEW = exampleDetail({ dates: [OPEN] });
/** One execution a year, newest first. */
const YEARS = Array.from({ length: LOG_LENGTH }, (_, year) =>
	doneDate(year + FIRST_NUMBER, `${String(LAST_YEAR - year)}-05-01`),
);
const LONG_LOG = exampleDetail({ dates: [OPEN, ...YEARS] });
const LONG_WORD = 'Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme';
const LONG_NAMED = { ...LOGGED, name: LONG_WORD, place: LONG_WORD };

/** All its weeks are over, so those without a mark are missing. */
const WEEKS_YEAR = 2026;
const WEEKLY = exampleWeekly(WEEKS_YEAR);
const WEEKLY_LONG = { ...WEEKLY, name: LONG_WORD, place: LONG_WORD };
const MISSING = 9;
const LAST_MISSING = weeksOfYear(WEEKS_YEAR)[MISSING - 1] ?? '';
const ADDED = '44444444-0000-4000-8000-000000000009';

/**
 * @param entry - The entry.
 * @returns It with the missing week confirmed.
 */
function confirmMissing(entry: MaintenanceDetail): MaintenanceDetail {
	const first = entry.confirmations.at(0);
	return {
		...entry,
		confirmationId: ADDED,
		confirmations: first === undefined ? [] : [...entry.confirmations, { ...first, id: ADDED }],
		weekly: {
			marks: [
				...(entry.weekly?.marks ?? []),
				{
					confirmationId: ADDED,
					note: null,
					reason: null,
					result: 'no_findings',
					state: 'confirmed',
					week: LAST_MISSING,
				},
			],
			periods: entry.weekly?.periods ?? [],
		},
	};
}

const weekName = (number: number): string =>
	t('maintenance.weeks.numbers', { count: 1, weeks: String(number) });

const meta = preview.meta({
	beforeEach() {
		registerMaintenanceTexts();
	},
	component: MaintenanceEntryPage,
	title: 'Maintenance/Entry page',
});

export const Open = meta.story({
	decorators: [applicationConfig(setup(SIMPLE))],
	async play({ canvas }) {
		await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent('Wartung Aufzug 1');
		await expect(canvas.getByRole('button', { name: t('maintenance.open.done') })).toBeVisible();
	},
});

/** Marks the report as seen with the keyboard alone. */
export const ReportSeen = meta.story({
	decorators: [
		applicationConfig(
			setup(SIMPLE, {
				setReport: (entry) => ({
					...entry,
					dates: [OPEN, { ...DONE, reportSeenAt: '2027-01-02T10:00:00.000Z' }],
				}),
			}),
		),
	],
	async play({ canvas }) {
		const seen = canvas.getByRole('button', { name: t('maintenance.record.reportSeen') });
		await expect(canvas.getByText(t('maintenance.status.hvDone'))).toBeVisible();

		seen.focus();
		await userEvent.keyboard('{Enter}');

		await waitFor(async () =>
			expect(canvas.getByText(t('maintenance.status.reportSeen'))).toBeVisible(),
		);
		await expect(canvas.queryByText(t('maintenance.status.hvDone'))).toBeNull();
		await expect(canvas.getByRole('heading', { level: 3, name: /2026/u })).toHaveFocus();
	},
});

/** Records the open date with the keyboard alone, and names where the focus goes. */
export const RecordsByKeyboard = meta.story({
	decorators: [
		applicationConfig(
			setup(SIMPLE, {
				done: (entry) => ({
					...entry,
					dates: [exampleDate(9, { due: addDays(TODAY, NEXT_YEAR) }), doneDate(1, TODAY), DONE],
				}),
			}),
		),
	],
	async play({ canvas }) {
		canvas.getByRole('button', { name: t('maintenance.open.done') }).focus();
		await userEvent.keyboard('{Enter}');
		const dialog = await canvas.findByRole('dialog', { name: t('maintenance.dialog.done') });
		const form = within(dialog);
		await waitFor(async () =>
			expect(form.getByLabelText(t('maintenance.dialog.day'))).toHaveFocus(),
		);

		form.getByRole('radio', { name: t('maintenance.record.noFindings') }).focus();
		await userEvent.keyboard(' ');
		form.getByRole('button', { name: t('maintenance.dialog.done') }).focus();
		await userEvent.keyboard('{Enter}');

		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		await expect(canvas.getByText(t('maintenance.detail.doneSaved'))).toBeVisible();
		await waitFor(async () => {
			await expect(document.activeElement?.id).toBe(`record-${exampleDate(1).id}`);
		});
	},
});

export const WithOutage = meta.story({
	decorators: [
		applicationConfig(
			setup(LOGGED, {
				setAppointment: (entry) => ({ ...entry, announcementReset: true }),
			}),
		),
	],
	async play({ canvas }) {
		await expect(canvas.getByText('Aufzug 1 steht')).toBeVisible();
		await userEvent.click(
			canvas.getByRole('button', { name: t('maintenance.open.appointmentSet') }),
		);
		const form = within(await canvas.findByRole('dialog'));
		await userEvent.type(form.getByLabelText(t('maintenance.dialog.appointmentDay')), '2030-05-14');
		await userEvent.click(form.getByRole('button', { name: t('maintenance.dialog.save') }));

		await waitFor(async () =>
			expect(canvas.getByText(t('maintenance.detail.announcementReset'))).toBeVisible(),
		);
	},
});

export const Overdue = meta.story({
	decorators: [applicationConfig(setup(OVERDUE))],
	async play({ canvas }) {
		await expect(canvas.getByText(t('maintenance.status.overdue'))).toBeVisible();
		await userEvent.click(canvas.getByRole('button', { name: t('maintenance.open.drop') }));
		const form = within(await canvas.findByRole('dialog'));
		await userEvent.type(form.getByLabelText(t('maintenance.dialog.reason')), 'Umbau');
		await userEvent.click(form.getByRole('button', { name: t('maintenance.dialog.cancel') }));
		await userEvent.click(
			await canvas.findByRole('button', { name: t('maintenance.dialog.keep') }),
		);
		await expect(form.getByLabelText(t('maintenance.dialog.reason'))).toHaveValue('Umbau');
	},
});

export const LongLog = meta.story({
	decorators: [applicationConfig(setup(LONG_LOG))],
	async play({ canvas }) {
		await expect(canvas.getAllByRole('article')).toHaveLength(LOG_LENGTH);
	},
});

export const Ended = meta.story({
	decorators: [applicationConfig(setup(ENDED))],
	async play({ canvas }) {
		await expect(
			canvas.getByRole('button', { name: t('maintenance.detail.resume') }),
		).toBeVisible();
		await expect(canvas.queryByRole('button', { name: t('maintenance.open.done') })).toBeNull();
	},
});

export const Empty = meta.story({
	decorators: [applicationConfig(setup(NEW))],
	async play({ canvas }) {
		await expect(canvas.getByText(t('maintenance.log.empty'))).toBeVisible();
		await userEvent.click(canvas.getByRole('button', { name: t('maintenance.detail.delete') }));
		await expect(await canvas.findByRole('dialog')).toHaveTextContent(
			t('maintenance.detail.deleteText'),
		);
	},
});

/** A weekly entry: its weeks, and nothing of single dates. */
export const Weekly = meta.story({
	decorators: [applicationConfig(setup(WEEKLY))],
	async play({ canvas }) {
		await userEvent.selectOptions(
			canvas.getByRole('combobox', { name: t('maintenance.weeks.year') }),
			String(WEEKS_YEAR),
		);
		await expect(
			canvas.getByRole('heading', { level: 2, name: t('maintenance.weeks.title') }),
		).toBeVisible();
		await expect(canvas.queryByRole('button', { name: t('maintenance.log.past') })).toBeNull();
		await expect(canvas.queryByRole('button', { name: t('maintenance.open.done') })).toBeNull();
	},
});

/** Confirms a week with the keyboard alone; its photo fails and can be sent again. */
export const ConfirmsWeekByKeyboard = meta.story({
	decorators: [
		applicationConfig(
			setup(WEEKLY, { confirmWeeks: confirmMissing }, { refuse: { send: 'upload_failed' } }),
		),
	],
	async play({ canvas }) {
		await userEvent.selectOptions(
			canvas.getByRole('combobox', { name: t('maintenance.weeks.year') }),
			String(WEEKS_YEAR),
		);
		canvas.getByRole('checkbox', { name: new RegExp(`^${weekName(MISSING)}\\b`, 'u') }).focus();
		await userEvent.keyboard(' ');
		await expect(canvas.getByText(t('maintenance.weeks.chosen', { count: 1 }))).toBeVisible();
		canvas.getByRole('button', { name: t('maintenance.weeks.confirm') }).focus();
		await userEvent.keyboard('{Enter}');

		const dialog = await canvas.findByRole('dialog', { name: t('maintenance.weeks.confirmTitle') });
		const form = within(dialog);
		await waitFor(async () =>
			expect(form.getByRole('checkbox', { name: t('maintenance.record.defect') })).toHaveFocus(),
		);
		const chooser = dialog.querySelector<HTMLInputElement>('input[type="file"]');
		if (chooser === null) throw new Error('no choice of files');
		await userEvent.upload(chooser, exampleFile('Liste.jpg'));
		await expect(form.getByText('Liste.jpg')).toBeVisible();
		form.getByRole('button', { name: t('maintenance.weeks.confirm') }).focus();
		await userEvent.keyboard('{Enter}');

		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		await expect(canvas.getByText(t('maintenance.weeks.confirmed'))).toBeVisible();
		await waitFor(async () => {
			await expect(document.activeElement?.id).toBe(`confirmation-${ADDED}`);
		});
		await expect(
			await canvas.findByRole('button', { name: t('tasks.attachments.retry') }),
		).toBeVisible();
	},
});

/** Two cells of weeks stand side by side on a phone, and nothing is cut off. */
export const WeeklyNarrow = meta.story({
	decorators: [applicationConfig(setup(WEEKLY_LONG))],
	globals: NARROW,
	async play({ canvas, canvasElement }) {
		const page = canvasElement.ownerDocument.documentElement;
		await waitFor(async () => expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth));
		const [first, second] = canvas
			.getAllByRole('checkbox')
			.map((week) => week.closest('label')?.getBoundingClientRect());
		await expect(first?.top).toBe(second?.top);
		await expect(Math.round(first?.height ?? 0)).toBeGreaterThanOrEqual(MIN_TARGET_PX);
	},
});

/** Long names without spaces wrap on a phone. */
export const Narrow = meta.story({
	decorators: [applicationConfig(setup(LONG_NAMED))],
	globals: NARROW,
	async play({ canvasElement }) {
		const page = canvasElement.ownerDocument.documentElement;
		await waitFor(async () => expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth));
	},
});
