import { applicationConfig } from '@storybook/angular-vite';
import { expect } from 'storybook/test';

import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { ContactBlock } from '#/help/contact-block';
import { provideFakeContact } from '#/help/testing/fake-contact';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	component: ContactBlock,
	decorators: [
		applicationConfig({
			providers: [provideFakeContact(null), provideFakeSession(null)],
		}),
	],
	title: 'Help/Contact block',
});

export const ContactUnavailable = meta.story({
	async play({ canvas }) {
		await expect(await canvas.findByText(t('help.contact.unavailable'))).toBeVisible();
		await expect(canvas.getByText(t('help.contact.warning'))).toBeVisible();
	},
});
