import { componentWrapperDecorator } from '@storybook/angular-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';

import { TaskMoveMenuComponent } from '#/tasks/task-move-menu';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const chosen = fn();

const meta = preview.meta({
	args: {
		targets: { down: 2, sections: [{ end: 4, id: 'progress', name: 'In Arbeit' }], up: null },
		taskId: 'one',
	},
	component: TaskMoveMenuComponent,
	decorators: [
		componentWrapperDecorator((story) => `<p id="task-link-one">Hecke schneiden</p>${story}`),
	],
	title: 'Tasks/Move menu',
});

export const Choose = meta.story({
	args: { chosen },
	async play({ canvas }) {
		const button = canvas.getByRole('button', { name: t('tasks.move.button') });
		await userEvent.click(button);
		await expect(await canvas.findByRole('button', { name: t('tasks.move.down') })).toBeVisible();
		await expect(canvas.queryByRole('button', { name: t('tasks.move.up') })).toBeNull();
		await userEvent.click(
			canvas.getByRole('button', { name: t('tasks.move.section', { name: 'In Arbeit' }) }),
		);
		await expect(chosen).toHaveBeenCalledWith({ index: 4, sectionId: 'progress' });
		await waitFor(async () => expect(button).toHaveAttribute('aria-expanded', 'false'));
		await expect(button).toHaveFocus();
	},
});

/** Another move is not loaded yet: the menu stays open and sends nothing. */
export const Blocked = meta.story({
	args: { blocked: true, chosen },
	async play({ canvas }) {
		chosen.mockClear();
		await userEvent.click(canvas.getByRole('button', { name: t('tasks.move.button') }));
		const down = await canvas.findByRole('button', { name: t('tasks.move.down') });
		await expect(down).toHaveAttribute('aria-disabled', 'true');
		await userEvent.click(down);
		await expect(chosen).not.toHaveBeenCalled();
		await expect(down).toBeVisible();
	},
});
