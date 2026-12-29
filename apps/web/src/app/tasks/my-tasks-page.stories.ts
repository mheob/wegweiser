/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { applicationConfig } from '@storybook/angular-vite';
import type { MyTask } from '@wegweiser/shared';
import { expect, userEvent, waitFor } from 'storybook/test';

import { projectPageProviders } from '#/projects/testing/project-page-providers';
import { MyTasksPage } from '#/tasks/my-tasks-page';
import { EXAMPLE_MY_TASKS, exampleMyTask, MY_TASKS } from '#/tasks/testing/example-my-tasks';
import { type FakeMyTasksApi, provideMyTasks } from '#/tasks/testing/fake-my-tasks-api';
import type { TasksAnswers } from '#/tasks/testing/fake-tasks-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const LONG = 'Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme';

const holder: { fake: FakeMyTasksApi | null } = { fake: null };

/**
 * What a load shows after a tick.
 *
 * @param method - What was sent.
 * @param args - The task first.
 */
const apply: TasksAnswers['apply'] = (method, args) => {
	const [id] = args;
	const completedAt = method === 'complete' ? '2027-01-05T10:00:00.000Z' : null;
	setTimeout(() => holder.fake?.complete(String(id), completedAt), 0);
};

/**
 * @param options - How the page finds things.
 * @param options.answers - How ticks are answered.
 * @param options.list - The tasks.
 * @param options.state - A list that is still on its way, or that could not be loaded.
 * @returns The decorator with the providers of the page.
 */
function setup({
	answers = { apply },
	list,
	state,
}: {
	readonly answers?: TasksAnswers;
	readonly list?: readonly MyTask[];
	readonly state?: 'error' | 'loading';
} = {}): ReturnType<typeof applicationConfig> {
	return applicationConfig({
		providers: [
			...projectPageProviders({ answers }),
			provideMyTasks(list, state, (fake) => {
				holder.fake = fake;
			}),
		],
	});
}

const meta = preview.meta({ component: MyTasksPage, title: 'Tasks/My tasks' });

export const Groups = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		for (const key of [
			'tasks.mine.overdue',
			'tasks.mine.upcoming',
			'tasks.mine.undated',
		] as const) {
			// oxlint-disable-next-line eslint/no-await-in-loop -- one after the other
			await expect(canvas.getByRole('heading', { level: 2, name: t(key) })).toBeVisible();
		}
		await expect(canvas.queryByRole('heading', { name: t('tasks.mine.done') })).toBeNull();
		await userEvent.click(canvas.getByRole('checkbox', { name: t('tasks.mine.showDone') }));
		await expect(
			await canvas.findByRole('heading', { level: 2, name: t('tasks.mine.done') }),
		).toBeVisible();
		await expect(canvas.getByRole('link', { name: 'Rasen mähen' })).toBeVisible();
	},
});

export const TickOff = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		const box = (name: string): HTMLElement =>
			canvas.getByRole('checkbox', { name: t('tasks.list.done', { name }) });
		await userEvent.click(box('Dachrinne reinigen'));
		await waitFor(async () => {
			await expect(canvas.queryByRole('link', { name: 'Dachrinne reinigen' })).toBeNull();
		});
		await expect(canvas.getByRole('status')).toHaveTextContent(
			t('tasks.list.completed', { name: 'Dachrinne reinigen' }),
		);
		await expect(box('Hecke schneiden')).toHaveFocus();
	},
});

export const Refused = meta.story({
	decorators: [setup({ answers: { refuse: 'forbidden' } })],
	async play({ canvas }) {
		const box = canvas.getByRole('checkbox', {
			name: t('tasks.list.done', { name: 'Dachrinne reinigen' }),
		});
		await userEvent.click(box);
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			t('projects.problem.forbidden'),
		);
		await expect(box).not.toBeChecked();
	},
});

export const Empty = meta.story({
	decorators: [setup({ list: [] })],
	async play({ canvas }) {
		await expect(canvas.getByText(t('tasks.mine.empty'))).toBeVisible();
	},
});

export const Loading = meta.story({
	decorators: [setup({ state: 'loading' })],
	async play({ canvas }) {
		await expect(canvas.getByText(t('tasks.mine.loading'))).toBeVisible();
	},
});

export const Failed = meta.story({
	decorators: [setup({ state: 'error' })],
	async play({ canvas }) {
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('tasks.mine.loadError'));
		await expect(canvas.getByRole('button', { name: t('projects.page.retry') })).toBeVisible();
	},
});

/** The rows are stacked, and long names do not widen the page. */
export const LongNamesNarrow = meta.story({
	decorators: [
		setup({
			list: [
				...EXAMPLE_MY_TASKS,
				exampleMyTask(MY_TASKS.paint, LONG, { parentName: LONG, projectName: LONG }),
			],
		}),
	],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		await expect(canvas.getByRole('link', { name: LONG })).toBeVisible();
		const { clientWidth, scrollWidth } = document.documentElement;
		await expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
	},
});
