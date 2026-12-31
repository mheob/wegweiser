/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { applicationConfig } from '@storybook/angular-vite';
import type { ProviderTask } from '@wegweiser/shared';
import { expect, within } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideStubRouter } from '#/auth/testing/stub-router';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { ProviderTasksComponent } from '#/providers/provider-tasks';
import { EXAMPLE_PROVIDER, EXAMPLE_PROVIDER_TASKS } from '#/providers/testing/example-providers';
import { provideProviderTasks } from '#/providers/testing/fake-providers-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** The smallest height of a control (`docs/agents/ui.md`, the token `--touch-min`). */
const MIN_TARGET_PX = 44;
const TIMES = 12;
const ID_DIGITS = 12;

/** The example tasks several times: open ones, then done ones. */
const MANY: ProviderTask[] = EXAMPLE_PROVIDER_TASKS.flatMap((task, index) =>
	Array.from({ length: TIMES }, (_, time) => ({
		...task,
		id: `aaaaaaaa-0000-4000-8000-${String(index * TIMES + time + 1).padStart(ID_DIGITS, '0')}`,
	})),
);

const LONG = 'Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme';
const [FIRST, ...OTHERS] = EXAMPLE_PROVIDER_TASKS;
const WITH_LONG_NAMES = [{ ...FIRST, name: LONG, parentName: LONG, projectName: LONG }, ...OTHERS];

/**
 * @param tasks - The tasks of the provider.
 * @param state - How their load stands; without it, they are there.
 * @returns The application config.
 */
function setup(tasks?: ProviderTask[], state?: number | 'loading'): ApplicationConfig {
	return {
		providers: [
			provideProviderTasks(tasks, state),
			provideProjects(),
			provideFakeSession(BOARD_ME),
			provideStubRouter(),
		],
	};
}

const meta = preview.meta({
	args: { providerId: EXAMPLE_PROVIDER.id },
	component: ProviderTasksComponent,
	decorators: [applicationConfig(setup())],
	title: 'Providers/Provider tasks',
});

/** One is overdue, one is a sub-task, and one is in an archived project. */
export const OpenAndDone = meta.story({
	async play({ canvas }) {
		await expect(canvas.getByRole('region', { name: t('providers.page.tasks') })).toBeVisible();
		const open = within(canvas.getByRole('table', { name: t('tasks.panel.open') }));
		const overdue = open.getByRole('row', { name: /Dachrinne reinigen Gartenpflege/u });
		await expect(within(overdue).getByText(t('status.overdue'))).toBeVisible();
		const archived = open.getByRole('row', { name: /Heizung/u });
		await expect(within(archived).getByText(t('providers.archived'))).toBeVisible();
		await expect(
			open.getByText(t('tasks.mine.parent', { name: 'Dachrinne reinigen' })),
		).toBeVisible();
		const done = within(canvas.getByRole('table', { name: t('tasks.mine.done') }));
		await expect(done.getByRole('link', { name: 'Rasen mähen' })).toHaveAttribute(
			'href',
			expect.stringContaining('/aufgaben/'),
		);
		await expect(done.queryByText(t('status.overdue'))).toBeNull();
	},
});

export const Many = meta.story({
	decorators: [applicationConfig(setup(MANY))],
	async play({ canvas }) {
		await expect(canvas.getAllByRole('link')).toHaveLength(MANY.length);
	},
});

export const None = meta.story({
	decorators: [applicationConfig(setup([]))],
	async play({ canvas }) {
		await expect(canvas.getByText(t('providers.page.tasksNone'))).toBeVisible();
		await expect(canvas.queryByRole('table')).toBeNull();
	},
});

export const Loading = meta.story({
	decorators: [applicationConfig(setup([], 'loading'))],
	async play({ canvas }) {
		await expect(canvas.getByRole('status')).toHaveTextContent(t('providers.page.tasksLoading'));
	},
});

export const Failed = meta.story({
	decorators: [applicationConfig(setup([], 0))],
	async play({ canvas }) {
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('providers.problem.loadTasks'));
		await expect(canvas.getByRole('button', { name: t('projects.page.retry') })).toBeVisible();
	},
});

/** Long names without spaces wrap on a phone with large text, and every link keeps its height. */
export const Narrow = meta.story({
	beforeEach() {
		document.documentElement.dataset['textsize'] = 'large';
		return () => {
			delete document.documentElement.dataset['textsize'];
		};
	},
	decorators: [applicationConfig(setup(WITH_LONG_NAMES))],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
		const heights = canvas.getAllByRole('link').map((link) => link.getBoundingClientRect().height);
		await expect(Math.min(...heights)).toBeGreaterThanOrEqual(MIN_TARGET_PX);
	},
});
