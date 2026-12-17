/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';

import type { AuthResult } from '#/auth/auth-actions';
import { AuthActions } from '#/auth/auth-actions';
import { SessionStore } from '#/auth/session-store';
import { SignInPage } from '#/auth/sign-in-page';
import { FakeAuthActions } from '#/auth/testing/fake-auth-actions';
import { StubRouter } from '#/auth/testing/stub-router';
import { StubSessionStore } from '#/auth/testing/stub-session-store';
import { WEBAUTHN_SUPPORTED } from '#/auth/webauthn-support';
import preview from '#storybook/preview';

/** A fake whose answer to the password sign-in a story picks. */
class SignInFake extends FakeAuthActions {
	public constructor(private readonly answerToPassword: AuthResult<'done' | 'totp'>) {
		super();
	}

	public override async signInPassword(): Promise<AuthResult<'done' | 'totp'>> {
		await Promise.resolve();
		this.calls.push('signInPassword');
		return this.answerToPassword;
	}
}

/**
 * The providers of the page for a story: the fake actions, a store that only counts, and a router that
 * only records where the page navigates.
 *
 * @param answer - The answer of the password sign-in.
 * @param webauthn - Whether the browser supports passkeys.
 * @returns The application config.
 */
function setup(answer: AuthResult<'done' | 'totp'>, webauthn = true): ApplicationConfig {
	return {
		providers: [
			{ provide: AuthActions, useValue: new SignInFake(answer) },
			{ provide: SessionStore, useClass: StubSessionStore },
			{ provide: Router, useClass: StubRouter },
			{
				provide: ActivatedRoute,
				useValue: { snapshot: { queryParamMap: { get: () => null } } },
			},
			{ provide: WEBAUTHN_SUPPORTED, useValue: webauthn },
		],
	};
}

const meta = preview.meta({
	component: SignInPage,
	title: 'Auth/Sign-in page',
});

export const Default = meta.story({
	decorators: [applicationConfig(setup({ ok: true, value: 'totp' }))],
	async play({ canvas }) {
		await expect(canvas.getByRole('heading', { level: 1, name: 'Anmelden' })).toBeVisible();
		await expect(canvas.getByRole('button', { name: 'Mit Passkey anmelden' })).toBeVisible();
		await expect(canvas.getByLabelText('E-Mail-Adresse')).toBeVisible();
		await expect(canvas.getByLabelText('Passwort')).toBeVisible();
		await expect(
			canvas.getByText('Kein Zugang mehr? Der Admin schickt einen neuen Einladungslink.'),
		).toBeVisible();
	},
});

export const CodeStep = meta.story({
	decorators: [applicationConfig(setup({ ok: true, value: 'totp' }))],
	async play({ canvas }) {
		await userEvent.type(canvas.getByLabelText('E-Mail-Adresse'), 'erika@example.org');
		await userEvent.type(canvas.getByLabelText('Passwort'), 'ein-langes-Beispielpasswort');
		await userEvent.click(canvas.getByRole('button', { name: 'Anmelden' }));
		const field = await canvas.findByLabelText('Code aus der Authenticator-App');
		await expect(field).toBeVisible();
		await waitFor(async () => expect(field).toHaveFocus());
		await expect(canvas.getByRole('button', { name: 'Bestätigen' })).toBeVisible();
		await expect(canvas.queryByLabelText('Passwort')).toBeNull();
	},
});

export const WrongPassword = meta.story({
	decorators: [applicationConfig(setup({ code: 'invalid_credentials', ok: false }))],
	async play({ canvas }) {
		await userEvent.type(canvas.getByLabelText('E-Mail-Adresse'), 'erika@example.org');
		await userEvent.type(canvas.getByLabelText('Passwort'), 'falsch');
		await userEvent.click(canvas.getByRole('button', { name: 'Anmelden' }));
		const alert = await canvas.findByRole('alert');
		await expect(alert).toHaveTextContent('E-Mail-Adresse oder Passwort stimmen nicht.');
		await waitFor(async () => expect(alert).toHaveFocus());
	},
});

export const NoPasskeySupport = meta.story({
	decorators: [applicationConfig(setup({ ok: true, value: 'totp' }, false))],
	async play({ canvas }) {
		await expect(canvas.queryByRole('button', { name: 'Mit Passkey anmelden' })).toBeNull();
		await expect(canvas.getByLabelText('E-Mail-Adresse')).toBeVisible();
		await expect(canvas.getByLabelText('Passwort')).toBeVisible();
	},
});
