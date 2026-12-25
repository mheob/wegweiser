/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { expect, userEvent } from 'storybook/test';

import { LinkPanelComponent } from '#/people/link-panel';
import { EXAMPLE_LINK } from '#/people/testing/fake-people-api';
import preview from '#storybook/preview';
import { storyLanguage, t } from '#storybook/translate';

/** @returns The last day of the example link, as the panel writes it in the language of the story. */
function expiryText(): string {
	return storyLanguage() === 'en' ? '8 January 2027' : '08.01.2027';
}

const meta = preview.meta({
	args: { name: 'Max Muster', result: EXAMPLE_LINK },
	component: LinkPanelComponent,
	title: 'People/Link panel',
});

export const WithoutMail = meta.story({
	async play({ canvas }) {
		await expect(
			canvas.getByRole('heading', { name: t('people.link.title', { name: 'Max Muster' }) }),
		).toBeVisible();
		await expect(canvas.getByRole('textbox')).toHaveValue(EXAMPLE_LINK.link);
		await expect(canvas.getByRole('textbox')).toHaveAttribute('readonly');
		const validUntil = t('people.link.validUntil', { date: expiryText() });
		await expect(canvas.getByText(validUntil)).toBeVisible();
		await expect(canvas.getByText(t('people.link.noMail'))).toBeVisible();
	},
});

export const WithMail = meta.story({
	args: { result: { ...EXAMPLE_LINK, mailSent: true } },
	async play({ canvas }) {
		await expect(canvas.getByText(t('people.link.mailSent'))).toBeVisible();
		await expect(canvas.queryByText(t('people.link.noMail'))).toBeNull();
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
		await userEvent.click(canvas.getByRole('button', { name: t('people.link.copy') }));
		await expect(await canvas.findByText(t('people.link.copied'))).toBeVisible();
		await expect(written).toEqual([EXAMPLE_LINK.link]);
	},
});
