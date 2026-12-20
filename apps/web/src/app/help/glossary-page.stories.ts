import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect } from 'storybook/test';

import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { GlossaryPage } from '#/help/glossary-page';
import { provideFakeContact } from '#/help/testing/fake-contact';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const ADDRESS = 'beirat@example.org';

const meta = preview.meta({
	component: GlossaryPage,
	decorators: [
		applicationConfig({
			providers: [provideRouter([]), provideFakeContact(ADDRESS), provideFakeSession(null)],
		}),
	],
	title: 'Help/Glossary',
});

export const PublicTerms = meta.story({
	async play({ canvas }) {
		await expect(canvas.getByText(t('help.glossary.passkey.term'))).toBeVisible();
		await expect(canvas.queryByText(t('help.glossary.board.term'))).not.toBeInTheDocument();
	},
});
