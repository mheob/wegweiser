/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { inject, provideAppInitializer } from '@angular/core';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import type { ScriptedAnswers } from '#/auth/testing/scripted-auth-actions';
import { ScriptedAuthActions, provideScripted } from '#/auth/testing/scripted-auth-actions';
import { TotpEnrollmentComponent } from '#/auth/totp-enrollment';
import { I18n } from '#/i18n/i18n';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

// cspell:disable-next-line
const URI = 'otpauth://totp/WEGweiser:max%40example.org?secret=ABC2DEF3GHI4JKL5&issuer=WEGweiser';

const holder: { fake: ScriptedAuthActions } = { fake: new ScriptedAuthActions() };

/**
 * The providers of the component for a story.
 *
 * @param answers - The answers of the actions.
 * @returns The application config.
 */
function setup(answers: ScriptedAnswers = {}): ApplicationConfig {
	return {
		providers: [
			provideScripted(holder, { enableTotp: { ok: true, value: { totpUri: URI } }, ...answers }),
			// The story does not run the locale applier, which would also set the form of address.
			provideAppInitializer(() => {
				inject(I18n).setForm(BOARD_ME.formOfAddress);
			}),
		],
	};
}

const meta = preview.meta({
	args: { password: 'ein-langes-Beispielpasswort' },
	component: TotpEnrollmentComponent,
	title: 'Auth/Totp enrollment',
});

export const ShowsSecret = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas }) {
		await expect(await canvas.findByRole('img', { name: t('auth.qrAlt') })).toBeVisible();
		// The example person is on the board: addressed with `du`.
		await expect(canvas.getByText(t('auth.totp.intro', { form: 'du' }))).toBeVisible();
		await expect(canvas.getByText(t('auth.totp.manualSecret'))).toBeVisible();
		await expect(canvas.getByText('ABC2 DEF3 GHI4 JKL5')).toBeVisible();
		await expect(canvas.getByLabelText(t('auth.codeLabel'))).toBeVisible();
		await expect(holder.fake.received['enableTotp']).toEqual(['ein-langes-Beispielpasswort']);
	},
});

export const WrongCode = meta.story({
	decorators: [applicationConfig(setup({ confirmTotp: { code: 'invalid_code', ok: false } }))],
	async play({ canvas }) {
		await userEvent.type(await canvas.findByLabelText(t('auth.codeLabel')), '123456');
		await userEvent.click(canvas.getByRole('button', { name: t('auth.confirm') }));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('auth.problem.invalidCode'));
		await expect(holder.fake.received['confirmTotp']).toEqual(['123456']);
	},
});
