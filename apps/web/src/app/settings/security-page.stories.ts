/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { applicationConfig } from '@storybook/angular-vite';
import type { MeResponse } from '@wegweiser/shared';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import type { ScriptedAnswers } from '#/auth/testing/scripted-auth-actions';
import { ScriptedAuthActions, provideScripted } from '#/auth/testing/scripted-auth-actions';
import { SecurityPage } from '#/settings/security-page';
import preview from '#storybook/preview';

const PASSKEY = {
	createdAt: new Date('2026-12-16T12:00:00Z'),
	id: 'passkey-1',
	name: 'Passkey vom 16.12.2026',
};
const SECOND_PASSKEY = {
	createdAt: new Date('2026-12-20T12:00:00Z'),
	id: 'passkey-2',
	name: 'Büro-Laptop',
};

const holder: { fake: ScriptedAuthActions } = { fake: new ScriptedAuthActions() };

/**
 * The providers of the page for a story.
 *
 * @param me - The signed-in person.
 * @param passkeys - The passkeys the person has.
 * @param answers - The answers of the actions.
 * @returns The application config.
 */
function setup(
	me: MeResponse,
	passkeys: readonly (typeof PASSKEY)[],
	answers: ScriptedAnswers = {},
): ApplicationConfig {
	return { providers: [provideScripted(holder, answers, passkeys), provideFakeSession(me)] };
}

const meta = preview.meta({
	component: SecurityPage,
	title: 'Settings/Security page',
});

export const OnePasskey = meta.story({
	decorators: [applicationConfig(setup(BOARD_ME, [PASSKEY]))],
	async play({ canvas }) {
		await expect(canvas.getByRole('heading', { level: 1, name: 'Sicherheit' })).toBeVisible();
		await expect(await canvas.findByText('Passkey vom 16.12.2026')).toBeVisible();
		await expect(canvas.getByText('angelegt am 16.12.2026')).toBeVisible();
		await expect(
			canvas.getByText(
				'Es ist nur ein Zugang eingerichtet. Mit einem zweiten kommst du auch hinein, wenn ein Gerät verloren geht.',
			),
		).toBeVisible();
		await expect(canvas.getByText('Nicht eingerichtet')).toBeVisible();
	},
});

export const TwoMethods = meta.story({
	decorators: [
		applicationConfig(
			setup({ ...BOARD_ME, methods: { passkeys: 2, password: false, sso: [], totp: false } }, [
				PASSKEY,
				SECOND_PASSKEY,
			]),
		),
	],
	async play({ canvas }) {
		await expect(await canvas.findByText('Büro-Laptop')).toBeVisible();
		await expect(canvas.queryByText(/Es ist nur ein Zugang eingerichtet/u)).toBeNull();
		await expect(canvas.getAllByRole('button', { name: 'Entfernen' })).toHaveLength(2);
	},
});

export const LastMethod = meta.story({
	decorators: [
		applicationConfig(
			setup(BOARD_ME, [PASSKEY], { deletePasskey: { code: 'last_sign_in_method', ok: false } }),
		),
	],
	async play({ canvas }) {
		await userEvent.click(await canvas.findByRole('button', { name: 'Entfernen' }));
		const dialog = await canvas.findByRole('dialog');
		await userEvent.click(within(dialog).getByRole('button', { name: 'Ja, entfernen' }));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			'Das ist der letzte Zugang. Bitte zuerst einen anderen einrichten.',
		);
		await expect(holder.fake.received['deletePasskey']).toEqual(['passkey-1']);
	},
});

export const RemovePasskey = meta.story({
	decorators: [
		applicationConfig(
			setup({ ...BOARD_ME, methods: { passkeys: 2, password: false, sso: [], totp: false } }, [
				PASSKEY,
				SECOND_PASSKEY,
			]),
		),
	],
	async play({ canvas }) {
		const name = await canvas.findByText('Büro-Laptop');
		const row = name.closest('li');
		if (row === null) throw new Error('row missing');
		await userEvent.click(within(row).getByRole('button', { name: 'Entfernen' }));
		await userEvent.click(
			within(await canvas.findByRole('dialog')).getByRole('button', { name: 'Ja, entfernen' }),
		);
		await expect(await canvas.findByText('Der Passkey wurde entfernt.')).toBeVisible();
		await waitFor(async () => expect(canvas.queryByText('Büro-Laptop')).toBeNull());
	},
});

export const PasswordSetUp = meta.story({
	decorators: [
		applicationConfig(
			setup({ ...BOARD_ME, methods: { passkeys: 1, password: true, sso: [], totp: true } }, [
				PASSKEY,
			]),
		),
	],
	async play({ canvas }) {
		await expect(await canvas.findByText('Eingerichtet')).toBeVisible();
		await expect(canvas.getByRole('button', { name: 'Passwort ändern' })).toBeVisible();

		await userEvent.click(canvas.getByRole('button', { name: 'Passwort ändern' }));
		await userEvent.type(
			canvas.getByLabelText('Aktuelles Passwort'),
			'ein-langes-Beispielpasswort',
		);
		await userEvent.type(canvas.getByLabelText('Neues Passwort'), 'ein-neues-Beispielpasswort');
		await userEvent.click(canvas.getByRole('button', { name: 'Passwort speichern' }));
		await expect(await canvas.findByText('Das Passwort wurde geändert.')).toBeVisible();
		await expect(holder.fake.received['changePassword']).toEqual(['ein-langes-Beispielpasswort']);
	},
});

export const RemovePassword = meta.story({
	decorators: [
		applicationConfig(
			setup(
				{ ...BOARD_ME, methods: { passkeys: 1, password: true, sso: [], totp: true } },
				[PASSKEY],
				{ disableTotp: { code: 'invalid_credentials', ok: false } },
			),
		),
	],
	async play({ canvas }) {
		const section = within(
			await canvas.findByRole('region', { name: 'Passwort und Authenticator-App' }),
		);
		await userEvent.click(section.getByRole('button', { name: 'Entfernen' }));
		const dialog = within(await canvas.findByRole('dialog'));
		await expect(
			dialog.getByText(
				'Passwort und Authenticator-App werden entfernt. Die Anmeldung geht danach nur noch mit den anderen Zugängen.',
			),
		).toBeVisible();
		await userEvent.type(dialog.getByLabelText('Passwort'), 'falsches-Beispielpasswort');
		await userEvent.click(dialog.getByRole('button', { name: 'Ja, entfernen' }));
		await expect(await dialog.findByRole('alert')).toHaveTextContent('Das Passwort stimmt nicht.');
		await expect(holder.fake.received['disableTotp']).toEqual(['falsches-Beispielpasswort']);
	},
});

export const SetUpPasswordHere = meta.story({
	decorators: [applicationConfig(setup(BOARD_ME, [PASSKEY]))],
	async play({ canvas }) {
		await userEvent.click(await canvas.findByRole('button', { name: 'Einrichten' }));
		await expect(canvas.getByLabelText('Passwort wiederholen')).toBeVisible();
	},
});

export const SignOutElsewhere = meta.story({
	decorators: [applicationConfig(setup(BOARD_ME, [PASSKEY]))],
	async play({ canvas }) {
		await userEvent.click(
			await canvas.findByRole('button', { name: 'Auf allen anderen Geräten abmelden' }),
		);
		await expect(await canvas.findByText('Alle anderen Geräte wurden abgemeldet.')).toBeVisible();
		await expect(holder.fake.calls).toContain('revokeOtherSessions');
	},
});
