import { HttpStatusCode } from '@angular/common/http';
import { applicationConfig } from '@storybook/angular-vite';
import type { ProjectDetail } from '@wegweiser/shared';
import { expect, fn, userEvent, waitFor } from 'storybook/test';

import { ActiveFiltersComponent } from '#/projects/active-filters';
import { ShownTasks } from '#/projects/shown-tasks';
import {
	ALL_FIELDS,
	LONG_FIELD,
	LONG_TEXT,
	projectWith,
	wideProject,
} from '#/projects/testing/fields-project';
import { provideFilters } from '#/projects/testing/filters-set';
import { projectPageProviders } from '#/projects/testing/project-page-providers';
import { EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';
import { provideProviders } from '#/providers/testing/fake-providers-api';
import type { FieldFilter } from '#/tasks/field-filter';
import { TaskActions } from '#/tasks/task-actions';
import { TaskRows } from '#/tasks/task-rows';
import { FIELDS } from '#/tasks/testing/example-fields';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const PROJECT = projectWith(...ALL_FIELDS);
const WIDE = wideProject();
const ROOFERS: FieldFilter = { kind: 'trade', trade: 'Dach' };

/** One filter for each field of the wide project. */
const EIGHT: Readonly<Record<string, FieldFilter>> = {
	[FIELDS.amount.id]: { from: null, kind: 'range', to: 99_900 },
	[FIELDS.choice.id]: { ids: ['o-open', 'o-ordered'], kind: 'oneOf' },
	[FIELDS.date.id]: { from: '2027-01-01', kind: 'range', to: '2027-12-31' },
	[FIELDS.number.id]: { from: null, kind: 'range', to: '1000' },
	[FIELDS.person.id]: { ids: ['p-max', 'p-erika', 'p-gone'], kind: 'oneOf' },
	[FIELDS.provider.id]: { ids: ['c-archived', 'c-garden', 'c-roof'], kind: 'oneOf' },
	[FIELDS.text.id]: { kind: 'empty' },
	[LONG_FIELD.id]: { kind: 'contains', text: LONG_TEXT },
};

/**
 * @param filters - The filters that are set.
 * @param project - The project.
 * @param state - How the load of the trades stands; leave it out for what is there.
 * @returns The decorator.
 */
function setup(
	filters: Readonly<Record<string, FieldFilter>>,
	project: Readonly<ProjectDetail> = PROJECT,
	state?: 'loading' | number,
): ReturnType<typeof applicationConfig> {
	return applicationConfig({
		providers: [
			...projectPageProviders(),
			ShownTasks,
			TaskActions,
			TaskRows,
			provideProviders(EXAMPLE_PROVIDERS, state),
			provideFilters(project, filters),
		],
	});
}

const removal = (condition: string): string => {
	const filter = t('tasks.filter.entry', { condition, field: FIELDS.provider.name });
	return t('tasks.filter.remove', { filter });
};

const meta = preview.meta({
	args: { edit: fn<() => void>(), project: PROJECT, unfocused: fn<() => void>() },
	component: ActiveFiltersComponent,
	title: 'Projects/Active filters',
});

export const One = meta.story({
	decorators: [setup({ [FIELDS.text.id]: { kind: 'contains', text: 'Dach' } })],
	async play({ args, canvas }) {
		await expect(canvas.getByRole('status')).toHaveTextContent(
			t('tasks.filter.count', { count: 1 }),
		);
		await userEvent.tab();
		await userEvent.keyboard('{Enter}');
		await expect(args.edit).toHaveBeenCalledWith(FIELDS.text.id);
		await userEvent.tab();
		await userEvent.keyboard('{Enter}');
		await expect(canvas.queryByRole('group')).toBeNull();
		await waitFor(async () => expect(args.unfocused).toHaveBeenCalledOnce());
	},
});

/** Removing with the keyboard goes from one entry to the next. */
export const Eight = meta.story({
	args: { project: WIDE },
	decorators: [setup(EIGHT, WIDE)],
	async play({ canvas }) {
		await expect(canvas.getAllByRole('listitem')).toHaveLength(8);
		await userEvent.tab();
		await userEvent.tab();
		const [, second] = canvas.getAllByRole('listitem');
		await userEvent.keyboard('{Enter}');
		await waitFor(async () => expect(second.querySelector('button')).toHaveFocus());
		await expect(canvas.getAllByRole('listitem')).toHaveLength(7);
	},
});

export const EightNarrow = meta.story({
	args: { project: WIDE },
	decorators: [setup(EIGHT, WIDE)],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		await expect(canvas.getByRole('button', { name: t('tasks.filter.clear') })).toBeVisible();
		await waitFor(async () =>
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth),
		);
	},
});

export const NoMatch = meta.story({
	decorators: [setup({ [FIELDS.text.id]: { kind: 'contains', text: 'Keller' } })],
	async play({ canvas }) {
		await expect(canvas.getByRole('status')).toHaveTextContent(
			t('tasks.filter.count', { count: 0 }),
		);
	},
});

export const TradesLoading = meta.story({
	decorators: [setup({ [FIELDS.provider.id]: ROOFERS }, PROJECT, 'loading')],
	async play({ canvas }) {
		const status = canvas.getByRole('status');
		await expect(status).toHaveTextContent(t('tasks.filter.count', { count: 3 }));
		await expect(status).toHaveTextContent(t('tasks.filter.tradesUnknown'));
	},
});

export const TradesFailed = meta.story({
	decorators: [
		setup({ [FIELDS.provider.id]: ROOFERS }, PROJECT, HttpStatusCode.InternalServerError),
	],
	async play({ canvas }) {
		const condition = t('tasks.filter.tradeText', { trade: 'Dach' });
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('tasks.filter.tradesFailed'));
		await expect(canvas.getByRole('button', { name: t('projects.page.retry') })).toBeVisible();
		await expect(
			canvas.getByRole('button', {
				name: removal(condition),
			}),
		).toBeVisible();
	},
});
