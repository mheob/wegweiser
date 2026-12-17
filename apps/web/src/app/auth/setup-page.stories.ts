/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { Router } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import type { MeResponse } from '@wegweiser/shared';
import { expect, userEvent, waitFor } from 'storybook/test';

import { SetupPage } from '#/auth/setup-page';
import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import type { ScriptedAnswers } from '#/auth/testing/scripted-auth-actions';
import { ScriptedAuthActions, provideScripted } from '#/auth/testing/scripted-auth-actions';
import { StubRouter } from '#/auth/testing/stub-router';
import { WEBAUTHN_SUPPORTED } from '#/auth/webauthn-support';
import preview from '#storybook/preview';

const NO_METHODS: MeResponse['methods'] = { passkeys: 0, password: false, sso: [], totp: false };

/** A Beirat person who has not set up a sign-in method yet: addressed with "du". */
const BOARD_SETUP: MeResponse = { ...BOARD_ME, methods: NO_METHODS, setupComplete: false };

/** A person of the property management in the same state: addressed with "Sie". */
const MANAGEMENT_SETUP: MeResponse = {
	...BOARD_SETUP,
	email: 'paula@example.org',
	formOfAddress: 'Sie',
	name: 'Paula Probe',
	permissions: ['amounts.read'],
	roles: ['property_management'],
};

const holder: { fake: ScriptedAuthActions } = { fake: new ScriptedAuthActions() };

/**
 * The providers of the page for a story.
 *
 * @param me - The person who sets up.
 * @param answers - The answers of the actions.
 * @param webauthn - Whether the browser supports passkeys.
 * @returns The application config.
 */
function setup(me: MeResponse, answers: ScriptedAnswers = {}, webauthn = true): ApplicationConfig {
	return {
		providers: [
			provideScripted(holder, answers),
			provideFakeSession(me),
			{ provide: Router, useClass: StubRouter },
			{ provide: WEBAUTHN_SUPPORTED, useValue: webauthn },
		],
	};
}

/**
 * Replaces the content of a field.
 *
 * @param field - The field.
 * @param value - The new content.
 */
async function fill(field: HTMLElement, value: string): Promise<void> {
	await userEvent.clear(field);
	await userEvent.type(field, value);
}

/**
 * Fills both password fields and presses `Weiter`.
 *
 * @param form - The password field, the repetition and the button.
 * @param first - The password.
 * @param second - The repetition.
 */
async function submit(
	form: readonly [HTMLElement, HTMLElement, HTMLElement],
	first: string,
	second: string,
): Promise<void> {
	await fill(form[0], first);
	await fill(form[1], second);
	await userEvent.click(form[2]);
}

const meta = preview.meta({
	component: SetupPage,
	title: 'Auth/Setup page',
});

export const ChooseMethodBoard = meta.story({
	decorators: [applicationConfig(setup(BOARD_SETUP))],
	async play({ canvas }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: 'Zugang einrichten' }),
		).toBeVisible();
		await expect(canvas.getByText('Wie möchtest du dich künftig anmelden?')).toBeVisible();
		await expect(canvas.getByRole('heading', { name: 'Passkey (empfohlen)' })).toBeVisible();
		await expect(
			canvas.getByRole('heading', { name: 'Passwort und Authenticator-App' }),
		).toBeVisible();
		await expect(canvas.getByRole('button', { name: 'Passkey einrichten' })).toBeVisible();
	},
});

export const ChooseMethodManagement = meta.story({
	decorators: [applicationConfig(setup(MANAGEMENT_SETUP))],
	async play({ canvas }) {
		await expect(canvas.getByText('Wie möchten Sie sich künftig anmelden?')).toBeVisible();
		await expect(
			canvas.getByText(
				'Sie melden sich mit Fingerabdruck, Gesicht oder der PIN Ihres Geräts an. Ein Passwort brauchen Sie dann nicht.',
			),
		).toBeVisible();
	},
});

export const NoPasskeySupport = meta.story({
	decorators: [applicationConfig(setup(BOARD_SETUP, {}, false))],
	async play({ canvas }) {
		await expect(canvas.getByText('Dieses Gerät unterstützt keine Passkeys.')).toBeVisible();
		await expect(canvas.queryByRole('button', { name: 'Passkey einrichten' })).toBeNull();
		await expect(canvas.getByLabelText('Passwort')).toBeVisible();
	},
});

export const PasswordRules = meta.story({
	decorators: [applicationConfig(setup(BOARD_SETUP))],
	async play({ canvas }) {
		const form = [
			canvas.getByLabelText('Passwort'),
			canvas.getByLabelText('Passwort wiederholen'),
			canvas.getByRole('button', { name: 'Weiter' }),
		] as const;

		await submit(form, 'elf-zeichen', 'elf-zeichen');
		await expect(await canvas.findByText('Mindestens 12 Zeichen.')).toBeVisible();

		await submit(form, 'ein-langes-Beispielpasswort', 'ein-anderes-Beispielpasswort');
		await expect(await canvas.findByText('Die Passwörter stimmen nicht überein.')).toBeVisible();
		await expect(holder.fake.calls).not.toContain('createPassword');
	},
});

export const PasswordThenCode = meta.story({
	decorators: [applicationConfig(setup(BOARD_SETUP))],
	async play({ canvas }) {
		await fill(canvas.getByLabelText('Passwort'), 'ein-langes-Beispielpasswort');
		await fill(canvas.getByLabelText('Passwort wiederholen'), 'ein-langes-Beispielpasswort');
		await userEvent.click(canvas.getByRole('button', { name: 'Weiter' }));

		await expect(await canvas.findByText('ABC2 DEF3 GHI4 JKL5')).toBeVisible();
		await expect(holder.fake.received['enableTotp']).toEqual(['ein-langes-Beispielpasswort']);

		await userEvent.type(canvas.getByLabelText('Code aus der Authenticator-App'), '123456');
		await userEvent.click(canvas.getByRole('button', { name: 'Bestätigen' }));
		await expect(await canvas.findByRole('heading', { name: 'Geschafft' })).toBeVisible();
	},
});

export const ResumeAfterPassword = meta.story({
	decorators: [
		applicationConfig(
			setup({ ...BOARD_SETUP, methods: { passkeys: 0, password: true, sso: [], totp: false } }),
		),
	],
	async play({ canvas }) {
		await expect(
			canvas.getByText(
				'Das Passwort ist schon gespeichert. Es fehlt nur noch die Authenticator-App.',
			),
		).toBeVisible();
		await expect(canvas.getByLabelText('Passwort')).toBeVisible();
		await expect(canvas.queryByLabelText('Passwort wiederholen')).toBeNull();

		await userEvent.type(canvas.getByLabelText('Passwort'), 'ein-langes-Beispielpasswort');
		await userEvent.click(canvas.getByRole('button', { name: 'Weiter' }));
		await expect(await canvas.findByText('ABC2 DEF3 GHI4 JKL5')).toBeVisible();
		await expect(holder.fake.calls).not.toContain('createPassword');
	},
});

export const ResumeWithWrongPassword = meta.story({
	decorators: [
		applicationConfig(
			setup(
				{ ...BOARD_SETUP, methods: { passkeys: 0, password: true, sso: [], totp: false } },
				{ enableTotp: { code: 'invalid_credentials', ok: false } },
			),
		),
	],
	async play({ canvas }) {
		await userEvent.type(canvas.getByLabelText('Passwort'), 'falsches-Beispielpasswort');
		await userEvent.click(canvas.getByRole('button', { name: 'Weiter' }));
		const alert = await canvas.findByRole('alert');
		await expect(alert).toHaveTextContent('Das Passwort stimmt nicht.');
		await waitFor(async () => expect(alert).toHaveFocus());
		await expect(canvas.getByLabelText('Passwort')).toBeVisible();
	},
});

export const PasskeyFailed = meta.story({
	decorators: [
		applicationConfig(setup(BOARD_SETUP, { addPasskey: { code: 'cancelled', ok: false } })),
	],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: 'Passkey einrichten' }));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			'Bitte noch einmal versuchen.',
		);
	},
});

export const Done = meta.story({
	decorators: [applicationConfig(setup(BOARD_SETUP))],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: 'Passkey einrichten' }));
		await expect(await canvas.findByRole('heading', { name: 'Geschafft' })).toBeVisible();
		await expect(holder.fake.received['addPasskey']).toEqual([
			expect.stringMatching(/^Passkey vom \d{2}\.\d{2}\.\d{4}$/u),
		]);
		await expect(canvas.getByText('Dein Zugang ist eingerichtet.')).toBeVisible();
		await expect(canvas.getByRole('button', { name: 'Jetzt einrichten' })).toBeVisible();
		await expect(canvas.getByRole('button', { name: 'Später' })).toBeVisible();
	},
});
