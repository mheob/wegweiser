import { applicationConfig, componentWrapperDecorator } from '@storybook/angular-vite';
import { expect, userEvent } from 'storybook/test';

import { projectPageProviders } from '#/projects/testing/project-page-providers';
import { ViewTabsComponent } from '#/projects/view-tabs';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	args: { panelId: 'story-panel' },
	component: ViewTabsComponent,
	title: 'Projects/View tabs',
});

export const Keyboard = meta.story({
	decorators: [
		componentWrapperDecorator(
			(story) =>
				`${story}<div id="story-panel" role="tabpanel" aria-labelledby="view-tab-list"></div>`,
		),
		applicationConfig({ providers: projectPageProviders() }),
	],
	async play({ canvas }) {
		const list = canvas.getByRole('tab', { name: t('tasks.view.list') });
		const board = canvas.getByRole('tab', { name: t('tasks.view.board') });
		await expect(list).toHaveAttribute('aria-selected', 'true');
		await userEvent.tab();
		await expect(list).toHaveFocus();
		await userEvent.keyboard('{ArrowRight}');
		await expect(board).toHaveFocus();
		await expect(board).toHaveAttribute('aria-selected', 'true');
	},
});
