import { expect, fn, userEvent } from 'storybook/test';

import { type PickerOption, PersonPickerComponent } from '#/tasks/person-picker';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const LONG = 'Treppenhausfluruntergeschossbeleuchtungsbeauftragte';

const OPTIONS: readonly PickerOption[] = [
	{ checked: true, id: 'erika', inactive: false, kind: 'person', name: 'Erika Beispiel' },
	{ checked: true, id: 'max', inactive: true, kind: 'person', name: 'Max Muster' },
	{ checked: false, id: 'board', inactive: false, kind: 'role', name: 'Beirat' },
];

const changed = fn();
/** Any refusal: the panel passes the text in its language. */
const REFUSAL = 'Diese Person kann nicht gewählt werden.';

const meta = preview.meta({
	args: { name: 'picker', options: OPTIONS, summaryKey: 'tasks.panel.changeResponsible' },
	component: PersonPickerComponent,
	title: 'Tasks/Person picker',
});

export const Choose = meta.story({
	args: { changed },
	async play({ canvas }) {
		await userEvent.click(
			canvas.getByText(t('tasks.panel.changeResponsible', { names: 'Erika Beispiel, Max Muster' })),
		);
		await expect(canvas.getByText(t('tasks.person.inactive'))).toBeVisible();
		await userEvent.click(canvas.getByRole('checkbox', { name: 'Beirat' }));
		await expect(changed).toHaveBeenCalledWith({ checked: true, option: OPTIONS[2] });
	},
});

export const Refused = meta.story({
	args: { problem: REFUSAL },
	async play({ canvas }) {
		await expect(canvas.getByRole('alert')).toHaveTextContent(REFUSAL);
	},
});

export const LongNamesNarrow = meta.story({
	args: {
		options: [{ checked: true, id: 'x', inactive: true, kind: 'person', name: LONG + LONG }],
	},
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas, canvasElement }) {
		await userEvent.click(canvas.getByText(new RegExp(LONG, 'u'), { selector: '.picker-summary' }));
		await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
	},
});
