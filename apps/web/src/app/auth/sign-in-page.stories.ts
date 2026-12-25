/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { applicationConfig } from '@storybook/angular-vite';
import type { SsoProvider } from '@wegweiser/shared';
import { SECOND_FACTOR_LOCKOUT } from '@wegweiser/shared';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import type { AuthResult } from '#/auth/auth-actions';
import { AuthActions } from '#/auth/auth-actions';
import { SessionStore } from '#/auth/session-store';
import { SignInPage } from '#/auth/sign-in-page';
import { FakeAuthActions } from '#/auth/testing/fake-auth-actions';
import { provideSsoOptions } from '#/auth/testing/fake-sso-options';
import { provideQuery } from '#/auth/testing/stub-route';
import { provideStubRouter } from '#/auth/testing/stub-router';
import { StubSessionStore } from '#/auth/testing/stub-session-store';
import { WEBAUTHN_SUPPORTED } from '#/auth/webauthn-support';
import { LocaleApi } from '#/i18n/locale-api';
import { StubLocaleApi } from '#/i18n/testing/stub-locale-api';
import { expectSwitchToTheOtherLanguage } from '#/i18n/testing/switch-language';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const CODE_ACCEPTED: AuthResult = { ok: true, value: undefined };

/** A fake whose answers to the password sign-in and to the code a story picks. */
class SignInFake extends FakeAuthActions {
	public constructor(
		private readonly answerToPassword: AuthResult<'done' | 'totp'>,
		private readonly answerToCode: AuthResult = CODE_ACCEPTED,
	) {
		super();
	}

	public override async signInPassword(): Promise<AuthResult<'done' | 'totp'>> {
		await Promise.resolve();
		this.calls.push('signInPassword');
		return this.answerToPassword;
	}

	public override async verifyTotp(): Promise<AuthResult> {
		await Promise.resolve();
		this.calls.push('verifyTotp');
		return this.answerToCode;
	}
}

/** What a story changes besides the answer of the password sign-in. */
interface PageOptions {
	/** The answer to the code. Default: success. */
	readonly code?: AuthResult;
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
			{ provide: AuthActions, useValue: new SignInFake(answer, options.code) },
			{ provide: SessionStore, useClass: StubSessionStore },
			provideStubRouter(),
			provideQuery(options.query),
			provideSsoOptions(options.providers),
			{ provide: WEBAUTHN_SUPPORTED, useValue: options.webauthn ?? true },
		],
	};
}

/**
 * Signs in with e-mail and password, so the page asks for the code.
 *
 * @param canvasElement - The story's root element.
 */
async function toCodeStep(canvasElement: HTMLElement): Promise<void> {
	const canvas = within(canvasElement);
	await userEvent.type(canvas.getByLabelText(t('auth.signIn.emailLabel')), 'erika@example.org');
	await userEvent.type(
		canvas.getByLabelText(t('auth.password.label')),
		'ein-langes-Beispielpasswort',
	);
	await userEvent.click(canvas.getByRole('button', { name: t('auth.signIn.submit') }));
}

/**
 * Types a code and confirms it.
 *
 * @param canvasElement - The story's root element.
 */
async function submitCode(canvasElement: HTMLElement): Promise<void> {
	const canvas = within(canvasElement);
	await userEvent.type(await canvas.findByLabelText(t('auth.codeLabel')), '123456');
	await userEvent.click(canvas.getByRole('button', { name: t('auth.confirm') }));
}

/**
 * Checks that the page is back on e-mail and password: the address stays, the password is asked
 * again, and the code is gone with its field.
 *
 * @param canvasElement - The story's root element.
 */
async function expectCredentialsAgain(canvasElement: HTMLElement): Promise<void> {
	const canvas = within(canvasElement);
	await expect(await canvas.findByLabelText(t('auth.signIn.emailLabel'))).toHaveValue(
		'erika@example.org',
	);
	await expect(canvas.getByLabelText(t('auth.password.label'))).toHaveValue('');
	await expect(canvas.queryByLabelText(t('auth.codeLabel'))).toBeNull();
}

/** The API double of the running story, to see what the page asked it to save. */
const localeApi: { current: StubLocaleApi } = { current: new StubLocaleApi() };

const meta = preview.meta({
	component: SignInPage,
	title: 'Auth/Sign-in page',
});

export const Default = meta.story({
	decorators: [applicationConfig(setup({ ok: true, value: 'totp' }))],
	async play({ canvas }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: t('auth.signIn.heading') }),
		).toBeVisible();
		await expect(canvas.getByRole('button', { name: t('auth.signIn.passkey') })).toBeVisible();
		await expect(canvas.getByLabelText(t('auth.signIn.emailLabel'))).toBeVisible();
		await expect(canvas.getByLabelText(t('auth.password.label'))).toBeVisible();
		await expect(canvas.getByText(t('auth.signIn.hint'))).toBeVisible();
		// Without configured providers, no SSO buttons.
		await expect(canvas.queryByRole('button', { name: /Google|Microsoft/u })).toBeNull();
	},
});

export const LanguageSwitch = meta.story({
	decorators: [
		applicationConfig(setup({ ok: true, value: 'totp' })),
		applicationConfig({
			providers: [
				{
					provide: LocaleApi,
					useFactory: () => {
						localeApi.current = new StubLocaleApi();
						return localeApi.current;
					},
				},
			],
		}),
	],
	async play({ canvas, canvasElement }) {
		await expect(canvas.getByRole('group', { name: t('settings.language.legend') })).toBeVisible();
		await expectSwitchToTheOtherLanguage(canvasElement, 'auth.signIn.heading');
		// Signed out, the choice lives on this device: nothing is sent to the API.
		await expect(localeApi.current.saved).toEqual([]);
	},
});

export const WithSso = meta.story({
	decorators: [
		applicationConfig(setup({ ok: true, value: 'totp' }, { providers: ['google', 'microsoft'] })),
	],
	async play({ canvas }) {
		await expect(canvas.getByRole('button', { name: t('auth.sso.signIn.google') })).toBeVisible();
		await expect(
			canvas.getByRole('button', { name: t('auth.sso.signIn.microsoft') }),
		).toBeVisible();
	},
});

export const SsoNotLinked = meta.story({
	decorators: [
		applicationConfig(
			setup({ ok: true, value: 'totp' }, { providers: ['google'], query: { fehler: 'sso' } }),
		),
	],
	async play({ canvas }) {
		const alert = await canvas.findByRole('alert');
		await expect(alert).toHaveTextContent(t('auth.signIn.error.sso'));
		await waitFor(async () => expect(alert).toHaveFocus());
	},
});

export const CodeStep = meta.story({
	decorators: [applicationConfig(setup({ ok: true, value: 'totp' }))],
	async play({ canvas }) {
		await userEvent.type(canvas.getByLabelText(t('auth.signIn.emailLabel')), 'erika@example.org');
		await userEvent.type(
			canvas.getByLabelText(t('auth.password.label')),
			'ein-langes-Beispielpasswort',
		);
		await userEvent.click(canvas.getByRole('button', { name: t('auth.signIn.submit') }));
		const field = await canvas.findByLabelText(t('auth.codeLabel'));
		await expect(field).toBeVisible();
		await waitFor(async () => expect(field).toHaveFocus());
		await expect(canvas.getByRole('button', { name: t('auth.confirm') })).toBeVisible();
		await expect(canvas.queryByLabelText(t('auth.password.label'))).toBeNull();
	},
});

export const CodeStepBack = meta.story({
	decorators: [applicationConfig(setup({ ok: true, value: 'totp' }))],
	async play({ canvas, canvasElement }) {
		await toCodeStep(canvasElement);
		await userEvent.type(await canvas.findByLabelText(t('auth.codeLabel')), '123');
		await userEvent.click(canvas.getByRole('button', { name: t('auth.signIn.back') }));
		await expectCredentialsAgain(canvasElement);
		await waitFor(async () =>
			expect(canvas.getByLabelText(t('auth.password.label'))).toHaveFocus(),
		);
		await expect(canvas.queryByRole('alert')).toBeNull();
	},
});

export const CodeStepExpired = meta.story({
	decorators: [
		applicationConfig(
			setup({ ok: true, value: 'totp' }, { code: { code: 'sign_in_expired', ok: false } }),
		),
	],
	async play({ canvas, canvasElement }) {
		await toCodeStep(canvasElement);
		await submitCode(canvasElement);
		const alert = await canvas.findByRole('alert');
		await expect(alert).toHaveTextContent(t('auth.signIn.error.signInExpired'));
		await waitFor(async () => expect(alert).toHaveFocus());
		await expectCredentialsAgain(canvasElement);
	},
});

export const CodeStepTooManyCodes = meta.story({
	decorators: [
		applicationConfig(
			setup({ ok: true, value: 'totp' }, { code: { code: 'too_many_codes', ok: false } }),
		),
	],
	async play({ canvas, canvasElement }) {
		await toCodeStep(canvasElement);
		await submitCode(canvasElement);
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			t('auth.signIn.error.tooManyCodes'),
		);
		await expectCredentialsAgain(canvasElement);
	},
});

export const CodeStepLocked = meta.story({
	decorators: [
		applicationConfig(
			setup({ ok: true, value: 'totp' }, { code: { code: 'account_locked', ok: false } }),
		),
	],
	async play({ canvas, canvasElement }) {
		await toCodeStep(canvasElement);
		await submitCode(canvasElement);
		const alert = await canvas.findByRole('alert');
		// The minutes come from `SECOND_FACTOR_LOCKOUT`, which also sets the API's lock.
		await expect(alert).toHaveTextContent(
			t('auth.signIn.error.accountLocked', { minutes: SECOND_FACTOR_LOCKOUT.minutes }),
		);
		await waitFor(async () => expect(alert).toHaveFocus());
		await expect(canvas.getByLabelText(t('auth.codeLabel'))).toBeVisible();
	},
});

export const WrongPassword = meta.story({
	decorators: [applicationConfig(setup({ code: 'invalid_credentials', ok: false }))],
	async play({ canvas }) {
		await userEvent.type(canvas.getByLabelText(t('auth.signIn.emailLabel')), 'erika@example.org');
		await userEvent.type(canvas.getByLabelText(t('auth.password.label')), 'falsch');
		await userEvent.click(canvas.getByRole('button', { name: t('auth.signIn.submit') }));
		const alert = await canvas.findByRole('alert');
		await expect(alert).toHaveTextContent(t('auth.signIn.error.invalidCredentials'));
		await waitFor(async () => expect(alert).toHaveFocus());
	},
});

export const NoPasskeySupport = meta.story({
	decorators: [applicationConfig(setup({ ok: true, value: 'totp' }, { webauthn: false }))],
	async play({ canvas }) {
		await expect(canvas.queryByRole('button', { name: t('auth.signIn.passkey') })).toBeNull();
		await expect(canvas.getByLabelText(t('auth.signIn.emailLabel'))).toBeVisible();
		await expect(canvas.getByLabelText(t('auth.password.label'))).toBeVisible();
	},
});
