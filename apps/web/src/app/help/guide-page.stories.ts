import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { of } from 'rxjs';
import { expect } from 'storybook/test';

import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { GuidePage } from '#/help/guide-page';
import { provideFakeContact } from '#/help/testing/fake-contact';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const ADDRESS = 'beirat@example.org';

const meta = preview.meta({
	component: GuidePage,
	decorators: [
		applicationConfig({
			providers: [provideRouter([]), provideFakeContact(ADDRESS), provideFakeSession(null)],
		}),
	],
	title: 'Help/Guide',
});

export const SignInGuide = meta.story({
	decorators: [
		applicationConfig({
			providers: [
				{
					provide: ActivatedRoute,
					useValue: { paramMap: of(convertToParamMap({ guide: 'sign-in-passkey' })) },
				},
			],
		}),
	],
	async play({ canvas }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: t('help.guide.signInPasskey.title') }),
		).toBeVisible();
		await expect(canvas.getByText(t('help.guide.signInPasskey.step2.text'))).toBeVisible();
		await expect(canvas.getByText(t('help.contact.warning'))).toBeVisible();
	},
});
