/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { Router } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import type { SsoProvider } from '@wegweiser/shared';
import { expect, userEvent, waitFor } from 'storybook/test';

import type { AuthResult } from '#/auth/auth-actions';
import { AuthActions } from '#/auth/auth-actions';
import { SessionStore } from '#/auth/session-store';
import { SignInPage } from '#/auth/sign-in-page';
import { FakeAuthActions } from '#/auth/testing/fake-auth-actions';
import { provideSsoOptions } from '#/auth/testing/fake-sso-options';
import { provideQuery } from '#/auth/testing/stub-route';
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

/** What a story changes besides the answer of the password sign-in. */
interface PageOptions {
	/** Whether the browser supports passkeys. Default: yes. */
	readonly webauthn?: boolean;
	/** The SSO providers the API names. Default: none. */
	readonly providers?: readonly SsoProvider[];
	/** The query the page was opened with. Default: none. */
	readonly query?: Readonly<Record<string, string>>;
}

/**
 * The providers of the page for a story: the fake actions, a store that only counts, and a router that
 * only records where the page navigates.
 *
 * @param answer - The answer of the password sign-in.
 * @param options - Passkey support, SSO providers and the query.
 * @returns The application config.
 */
function setup(answer: AuthResult<'done' | 'totp'>, options: PageOptions = {}): ApplicationConfig {
	return {
		providers: [
			{ provide: AuthActions, useValue: new SignInFake(answer) },
			{ provide: SessionStore, useClass: StubSessionStore },
			{ provide: Router, useClass: StubRouter },
			provideQuery(options.query),
			provideSsoOptions(options.providers),
			{ provide: WEBAUTHN_SUPPORTED, useValue: options.webauthn ?? true },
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
		// Without configured providers, no SSO buttons.
		await expect(canvas.queryByRole('button', { name: /Google|Microsoft/u })).toBeNull();
	},
});

export const WithSso = meta.story({
	decorators: [
		applicationConfig(setup({ ok: true, value: 'totp' }, { providers: ['google', 'microsoft'] })),
	],
	async play({ canvas }) {
		await expect(canvas.getByRole('button', { name: 'Mit Google anmelden' })).toBeVisible();
		await expect(canvas.getByRole('button', { name: 'Mit Microsoft anmelden' })).toBeVisible();
	},
});

export const SsoNotLinked = meta.story({
	decorators: [
		applicationConfig(
			setup({ ok: true, value: 'totp' }, { providers: ['google'], query: { fehler: 'sso' } }),
		),
	],
	async play({ canvas }) {
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			'Dieses Konto ist mit keinem Zugang verknüpft. Ein Google- oder Microsoft-Konto lässt sich erst nach der Einrichtung über den Einladungslink verwenden.',
		);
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
	decorators: [applicationConfig(setup({ ok: true, value: 'totp' }, { webauthn: false }))],
	async play({ canvas }) {
		await expect(canvas.queryByRole('button', { name: 'Mit Passkey anmelden' })).toBeNull();
		await expect(canvas.getByLabelText('E-Mail-Adresse')).toBeVisible();
		await expect(canvas.getByLabelText('Passwort')).toBeVisible();
	},
});
