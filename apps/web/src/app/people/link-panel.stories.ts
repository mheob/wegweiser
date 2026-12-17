/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { expect, userEvent } from 'storybook/test';

import { LinkPanelComponent } from '#/people/link-panel';
import { EXAMPLE_LINK } from '#/people/testing/fake-people-api';
import preview from '#storybook/preview';

const meta = preview.meta({
	args: { name: 'Max Muster', result: EXAMPLE_LINK },
	component: LinkPanelComponent,
	title: 'People/Link panel',
});

export const WithoutMail = meta.story({
	async play({ canvas }) {
		await expect(canvas.getByRole('heading', { name: 'Link für Max Muster' })).toBeVisible();
		await expect(canvas.getByRole('textbox')).toHaveValue(EXAMPLE_LINK.link);
		await expect(canvas.getByRole('textbox')).toHaveAttribute('readonly');
		await expect(
			canvas.getByText('Gültig bis 08.01.2027. Der Link funktioniert nur einmal.'),
		).toBeVisible();
		await expect(
			canvas.getByText('Es wurde keine E-Mail verschickt. Bitte den Link selbst weitergeben.'),
		).toBeVisible();
	},
});

export const WithMail = meta.story({
	args: { result: { ...EXAMPLE_LINK, mailSent: true } },
	async play({ canvas }) {
		await expect(canvas.getByText('Die E-Mail mit dem Link ist verschickt.')).toBeVisible();
		await expect(canvas.queryByText(/Es wurde keine E-Mail verschickt/u)).toBeNull();
	},
});

export const Copy = meta.story({
	async play({ canvas }) {
		const written: string[] = [];
		Object.defineProperty(navigator, 'clipboard', {
			configurable: true,
			value: {
				writeText: async (text: string) => {
					await Promise.resolve();
					written.push(text);
				},
			},
		});
		await userEvent.click(canvas.getByRole('button', { name: 'Link kopieren' }));
		await expect(await canvas.findByText('Kopiert')).toBeVisible();
		await expect(written).toEqual([EXAMPLE_LINK.link]);
	},
});
