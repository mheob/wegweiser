import { HttpStatusCode } from '@angular/common/http';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';

import { ADMIN_ME } from '#/auth/testing/example-people';
import { FilterFormComponent } from '#/projects/filter-form';
import {
	ALL_FIELDS,
	LONG_FIELD,
	projectWith,
	wideProject,
} from '#/projects/testing/fields-project';
import { provideFilters } from '#/projects/testing/filters-set';
import { projectPageProviders } from '#/projects/testing/project-page-providers';
import { EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';
import { provideProviders } from '#/providers/testing/fake-providers-api';
import { FIELDS } from '#/tasks/testing/example-fields';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const PROJECT = projectWith(...ALL_FIELDS);
const NARROW = { viewport: { isRotated: false, value: 'mobile1' } };

const amountLabel = (key: 'tasks.filter.from' | 'tasks.filter.to'): string =>
	t('tasks.fields.amountLabel', { name: t(key) });

const fits = async (): Promise<void> =>
	expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

const meta = preview.meta({
	args: { applied: fn<() => void>(), fieldId: null, project: PROJECT },
	component: FilterFormComponent,
	decorators: [applicationConfig({ providers: [...projectPageProviders(), provideProviders()] })],
	title: 'Projects/Filter form',
});

/** Everything works without a mouse: the keys choose the field and what it must hold. */
export const NoField = meta.story({
	async play({ canvas }) {
		await userEvent.tab();
		const field = canvas.getByLabelText(t('tasks.filter.field'));
		await expect(field).toHaveFocus();
		await userEvent.keyboard('{Tab}{Enter}');
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('tasks.filter.fieldError'));
		await expect(field).toHaveFocus();

		await userEvent.selectOptions(field, FIELDS.text.id);
		await expect(canvas.queryByRole('alert')).toBeNull();
	},
});

export const Options = meta.story({
	args: { fieldId: FIELDS.choice.id },
	async play({ args, canvas }) {
		const apply = canvas.getByRole('button', { name: t('tasks.filter.apply') });
		const open = canvas.getByRole('checkbox', { name: 'Offen' });
		await userEvent.click(apply);
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('tasks.filter.chooseError'));
		await expect(open).toHaveFocus();
		await userEvent.keyboard(' ');
		await expect(open).toBeChecked();
		await userEvent.click(apply);
		await expect(args.applied).toHaveBeenCalledWith(FIELDS.choice.id);
	},
});

export const Text = meta.story({
	args: { fieldId: FIELDS.text.id },
	async play({ args, canvas }) {
		const text = canvas.getByLabelText(t('tasks.filter.contains'));
		await userEvent.click(text);
		await userEvent.keyboard('   {Enter}');
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('tasks.filter.textError'));
		await expect(text).toHaveFocus();
		await userEvent.keyboard('Dach{Enter}');
		await expect(args.applied).toHaveBeenCalledWith(FIELDS.text.id);
	},
});

/** Ticking "not given" takes the other controls away, and the box keeps the focus. */
export const Empty = meta.story({
	args: { fieldId: FIELDS.text.id },
	async play({ canvas }) {
		const empty = canvas.getByRole('checkbox', { name: t('tasks.filter.empty') });
		empty.focus();
		await userEvent.keyboard(' ');
		await expect(canvas.queryByLabelText(t('tasks.filter.contains'))).toBeNull();
		await expect(empty).toHaveFocus();
		await userEvent.keyboard(' ');
		await expect(canvas.getByLabelText(t('tasks.filter.contains'))).toBeVisible();
	},
});

/** What cannot be read stays where it was typed. */
export const NumberRefused = meta.story({
	args: { fieldId: FIELDS.number.id },
	async play({ canvas }) {
		const from = canvas.getByLabelText(t('tasks.filter.from'));
		await userEvent.click(from);
		await userEvent.keyboard('zwölf{Enter}');
		await expect(canvas.getByRole('alert')).toBeVisible();
		await expect(from).toHaveValue('zwölf');
		await expect(from).toHaveFocus();
		await expect(from).toBeInvalid();
	},
});

/** The start lies after the end. */
export const AmountsRefused = meta.story({
	args: { fieldId: FIELDS.amount.id },
	async play({ canvas }) {
		await userEvent.type(canvas.getByLabelText(amountLabel('tasks.filter.from')), '100');
		await userEvent.type(canvas.getByLabelText(amountLabel('tasks.filter.to')), '99{Enter}');
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('tasks.filter.orderError'));
		await expect(canvas.getByLabelText(amountLabel('tasks.filter.to'))).toHaveFocus();
	},
});

export const Dates = meta.story({
	args: { fieldId: FIELDS.date.id },
	async play({ args, canvas }) {
		await userEvent.type(canvas.getByLabelText(t('tasks.filter.from')), '2027-02-01');
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.filter.apply') }));
		await expect(args.applied).toHaveBeenCalledWith(FIELDS.date.id);
	},
});

/** A person whom no task has any more is still shown as chosen. */
export const People = meta.story({
	args: { fieldId: FIELDS.person.id },
	decorators: [
		applicationConfig({
			providers: [
				provideFilters(PROJECT, {
					[FIELDS.person.id]: { ids: ['p-max', 'p-gone'], kind: 'oneOf' },
				}),
			],
		}),
	],
	async play({ canvas }) {
		await expect(canvas.getByRole('checkbox', { name: 'Max Muster' })).toBeChecked();
		await expect(
			canvas.getByRole('checkbox', { name: t('tasks.filter.gonePeople', { count: 1 }) }),
		).toBeChecked();
	},
});

export const Companies = meta.story({
	args: { fieldId: FIELDS.provider.id },
	async play({ canvas }) {
		await expect(canvas.getByRole('radio', { name: t('tasks.filter.byCompany') })).toBeChecked();
		await expect(canvas.getByRole('checkbox', { name: /Alte Gärtnerei/u })).toBeVisible();
	},
});

/** Without the permission for the service providers there are no trades to choose. */
export const CompaniesWithoutTrades = meta.story({
	args: { fieldId: FIELDS.provider.id },
	decorators: [applicationConfig({ providers: projectPageProviders({ me: ADMIN_ME }) })],
	async play({ canvas }) {
		await expect(canvas.queryByRole('radio')).toBeNull();
		await expect(canvas.getByRole('checkbox', { name: /Alte Gärtnerei/u })).toBeVisible();
	},
});

export const Trades = meta.story({
	args: { fieldId: FIELDS.provider.id },
	async play({ args, canvas }) {
		await userEvent.click(canvas.getByRole('radio', { name: t('tasks.filter.byTrade') }));
		const trade = canvas.getByRole('combobox', { name: t('tasks.filter.byTrade') });
		await userEvent.selectOptions(trade, 'Winterdienst');
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.filter.apply') }));
		await expect(args.applied).toHaveBeenCalledWith(FIELDS.provider.id);
	},
});

export const TradesLoading = meta.story({
	args: { fieldId: FIELDS.provider.id },
	decorators: [applicationConfig({ providers: [provideProviders(EXAMPLE_PROVIDERS, 'loading')] })],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('radio', { name: t('tasks.filter.byTrade') }));
		await expect(canvas.getByRole('status')).toHaveTextContent(t('tasks.filter.tradesLoading'));
	},
});

/** Trying again takes the button away at once, so the focus is already at the trades. */
export const TradesFailed = meta.story({
	args: { fieldId: FIELDS.provider.id },
	decorators: [
		applicationConfig({
			providers: [provideProviders(EXAMPLE_PROVIDERS, HttpStatusCode.InternalServerError)],
		}),
	],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('radio', { name: t('tasks.filter.byTrade') }));
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('tasks.filter.tradesFailed'));
		const retry = canvas.getByRole('button', { name: t('projects.page.retry') });
		retry.focus();
		await userEvent.keyboard('{Enter}');
		await expect(canvas.getByRole('combobox', { name: t('tasks.filter.byTrade') })).toHaveFocus();
	},
});

/** Long names of fields, people and companies wrap and do not widen the page. */
export const LongNamesNarrow = meta.story({
	args: { fieldId: LONG_FIELD.id, project: wideProject() },
	globals: NARROW,
	async play({ canvas }) {
		await waitFor(fits);
		await userEvent.selectOptions(
			canvas.getByLabelText(t('tasks.filter.field')),
			FIELDS.provider.id,
		);
		await fits();
		await userEvent.selectOptions(canvas.getByLabelText(t('tasks.filter.field')), FIELDS.date.id);
		await fits();
	},
});
