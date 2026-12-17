/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import type { ScriptedAnswers } from '#/auth/testing/scripted-auth-actions';
import { ScriptedAuthActions, provideScripted } from '#/auth/testing/scripted-auth-actions';
import { TotpEnrollmentComponent } from '#/auth/totp-enrollment';
import preview from '#storybook/preview';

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
			provideFakeSession(BOARD_ME),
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
		await expect(
			await canvas.findByRole('img', { name: 'QR-Code für die Authenticator-App' }),
		).toBeVisible();
		await expect(canvas.getByText('Oder diesen Schlüssel von Hand eingeben:')).toBeVisible();
		await expect(canvas.getByText('ABC2 DEF3 GHI4 JKL5')).toBeVisible();
		await expect(canvas.getByLabelText('Code aus der Authenticator-App')).toBeVisible();
		await expect(holder.fake.received['enableTotp']).toEqual(['ein-langes-Beispielpasswort']);
	},
});

export const WrongCode = meta.story({
	decorators: [applicationConfig(setup({ confirmTotp: { code: 'invalid_code', ok: false } }))],
	async play({ canvas }) {
		await userEvent.type(await canvas.findByLabelText('Code aus der Authenticator-App'), '123456');
		await userEvent.click(canvas.getByRole('button', { name: 'Bestätigen' }));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			'Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben.',
		);
		await expect(holder.fake.received['confirmTotp']).toEqual(['123456']);
	},
});
