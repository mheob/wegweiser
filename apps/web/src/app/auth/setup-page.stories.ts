/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { inject, provideAppInitializer } from '@angular/core';
import { Router } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import type { MeResponse, SsoProvider } from '@wegweiser/shared';
import { expect, userEvent, waitFor } from 'storybook/test';

import { SetupPage } from '#/auth/setup-page';
import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideSsoOptions } from '#/auth/testing/fake-sso-options';
import type { ScriptedAnswers } from '#/auth/testing/scripted-auth-actions';
import { ScriptedAuthActions, provideScripted } from '#/auth/testing/scripted-auth-actions';
import { provideQuery } from '#/auth/testing/stub-route';
import { StubRouter } from '#/auth/testing/stub-router';
import { WEBAUTHN_SUPPORTED } from '#/auth/webauthn-support';
import { I18n } from '#/i18n/i18n';
import { LocaleApi } from '#/i18n/locale-api';
import { StubLocaleApi } from '#/i18n/testing/stub-locale-api';
import { expectSwitchToTheOtherLanguage } from '#/i18n/testing/switch-language';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const NO_METHODS: MeResponse['methods'] = { passkeys: 0, password: false, sso: [], totp: false };

/** The Beirat is addressed with `du`: the example person of most stories is `BOARD_SETUP`. */
const DU = { form: 'du' } as const;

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

/** What a story changes besides the person and the answers. */
interface PageOptions {
	/** Whether the browser supports passkeys. Default: yes. */
	readonly webauthn?: boolean;
	/** The SSO providers the API names. Default: none. */
	readonly providers?: readonly SsoProvider[];
	/** The query the page was opened with. Default: none. */
	readonly query?: Readonly<Record<string, string>>;
}

/**
 * The providers of the page for a story.
 *
 * @param me - The person who sets up.
 * @param answers - The answers of the actions.
 * @param page - Passkey support, SSO providers and the query.
 * @returns The application config.
 */
function setup(
	me: MeResponse,
	answers: ScriptedAnswers = {},
	page: PageOptions = {},
): ApplicationConfig {
	return {
		providers: [
			provideScripted(holder, answers),
			provideFakeSession(me),
			provideQuery(page.query),
			provideSsoOptions(page.providers),
			{ provide: Router, useClass: StubRouter },
			{ provide: WEBAUTHN_SUPPORTED, useValue: page.webauthn ?? true },
			// The story does not run the locale applier, which would also set the form of address.
			provideAppInitializer(() => {
				inject(I18n).setForm(me.formOfAddress);
			}),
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
 * Fills both password fields and presses the continue button.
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
			canvas.getByRole('heading', { level: 1, name: t('auth.setup.heading') }),
		).toBeVisible();
		await expect(canvas.getByText(t('auth.setup.lead', DU))).toBeVisible();
		await expect(
			canvas.getByRole('heading', { name: t('auth.setup.passkey.heading') }),
		).toBeVisible();
		await expect(
			canvas.getByRole('heading', { name: t('auth.setup.password.heading') }),
		).toBeVisible();
		await expect(
			canvas.getByRole('button', { name: t('auth.setup.passkey.button') }),
		).toBeVisible();
		// Without configured providers, no third card.
		await expect(canvas.queryByRole('heading', { name: t('auth.setup.sso.heading') })).toBeNull();
	},
});

export const LanguageSwitch = meta.story({
	decorators: [
		applicationConfig(setup(BOARD_SETUP)),
		// The person is signed in during the setup, so the choice is saved on the server.
		applicationConfig({ providers: [{ provide: LocaleApi, useClass: StubLocaleApi }] }),
	],
	async play({ canvas, canvasElement }) {
		await expect(canvas.getByRole('group', { name: t('settings.language.legend') })).toBeVisible();
		await expectSwitchToTheOtherLanguage(canvasElement, 'auth.setup.heading');
	},
});

export const SsoCardBoard = meta.story({
	decorators: [applicationConfig(setup(BOARD_SETUP, {}, { providers: ['google', 'microsoft'] }))],
	async play({ canvas }) {
		await expect(canvas.getByRole('heading', { name: t('auth.setup.sso.heading') })).toBeVisible();
		await expect(canvas.getByText(t('auth.setup.sso.text', DU))).toBeVisible();
		await expect(canvas.getByRole('button', { name: t('auth.sso.link.microsoft') })).toBeVisible();

		await userEvent.click(canvas.getByRole('button', { name: t('auth.sso.link.google') }));
		await expect(holder.fake.received['linkSocial']).toEqual([['google', '/einrichten']]);
	},
});

export const SsoCardManagement = meta.story({
	decorators: [applicationConfig(setup(MANAGEMENT_SETUP, {}, { providers: ['microsoft'] }))],
	async play({ canvas }) {
		await expect(canvas.getByText(t('auth.setup.sso.text'))).toBeVisible();
		await expect(canvas.queryByRole('button', { name: t('auth.sso.link.google') })).toBeNull();
	},
});

export const SsoLinked = meta.story({
	decorators: [
		applicationConfig(
			setup(
				{ ...BOARD_ME, methods: { ...NO_METHODS, sso: ['google'] }, setupComplete: true },
				{},
				{ providers: ['google'], query: { verknuepft: '1' } },
			),
		),
	],
	async play({ canvas }) {
		await expect(canvas.getByRole('heading', { name: t('auth.setup.done.heading') })).toBeVisible();
		await expect(canvas.getByText(t('auth.setup.done.text', DU))).toBeVisible();
	},
});

export const SsoLinkFailed = meta.story({
	decorators: [
		applicationConfig(setup(BOARD_SETUP, {}, { providers: ['google'], query: { fehler: 'sso' } })),
	],
	async play({ canvas }) {
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('auth.problem.linkFailed'));
		await expect(canvas.getByRole('heading', { name: t('auth.setup.sso.heading') })).toBeVisible();
	},
});

export const SsoLinkRefused = meta.story({
	decorators: [
		applicationConfig(
			setup(
				BOARD_SETUP,
				{ linkSocial: { code: 'session_not_fresh', ok: false } },
				{
					providers: ['google'],
				},
			),
		),
	],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('auth.sso.link.google') }));
		const alert = await canvas.findByRole('alert');
		// The setup page has no way to sign in again, and without a method nobody can: a new link.
		await expect(alert).toHaveTextContent(t('auth.setup.sessionExpired'));
		await waitFor(async () => expect(alert).toHaveFocus());
	},
});

export const PasswordRefusedAfterADay = meta.story({
	decorators: [
		applicationConfig(
			setup(BOARD_SETUP, { createPassword: { code: 'session_not_fresh', ok: false } }),
		),
	],
	async play({ canvas }) {
		await fill(canvas.getByLabelText(t('auth.password.label')), 'ein-langes-Beispielpasswort');
		await fill(
			canvas.getByLabelText(t('auth.password.repeatLabel')),
			'ein-langes-Beispielpasswort',
		);
		await userEvent.click(canvas.getByRole('button', { name: t('auth.continue') }));
		const alert = await canvas.findByRole('alert');
		await expect(alert).toHaveTextContent(t('auth.setup.sessionExpired'));
		await waitFor(async () => expect(alert).toHaveFocus());
	},
});

export const PasskeyRefusedWithPassword = meta.story({
	decorators: [
		applicationConfig(
			setup(
				{ ...BOARD_SETUP, methods: { passkeys: 0, password: true, sso: [], totp: false } },
				{ addPasskey: { code: 'session_not_fresh', ok: false } },
			),
		),
	],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('auth.setup.passkey.button') }));
		const alert = await canvas.findByRole('alert');
		// Password and app need no fresh session, and a reset would delete the password.
		await expect(alert).toHaveTextContent(t('auth.setup.finishWithPassword'));
		await waitFor(async () => expect(alert).toHaveFocus());
	},
});

export const ChooseMethodManagement = meta.story({
	decorators: [applicationConfig(setup(MANAGEMENT_SETUP))],
	async play({ canvas }) {
		await expect(canvas.getByText(t('auth.setup.lead'))).toBeVisible();
		await expect(canvas.getByText(t('auth.setup.passkey.text'))).toBeVisible();
	},
});

export const NoPasskeySupport = meta.story({
	decorators: [applicationConfig(setup(BOARD_SETUP, {}, { webauthn: false }))],
	async play({ canvas }) {
		await expect(canvas.getByText(t('auth.setup.passkey.unsupported'))).toBeVisible();
		await expect(canvas.queryByRole('button', { name: t('auth.setup.passkey.button') })).toBeNull();
		await expect(canvas.getByLabelText(t('auth.password.label'))).toBeVisible();
	},
});

export const PasswordRules = meta.story({
	decorators: [applicationConfig(setup(BOARD_SETUP))],
	async play({ canvas }) {
		const form = [
			canvas.getByLabelText(t('auth.password.label')),
			canvas.getByLabelText(t('auth.password.repeatLabel')),
			canvas.getByRole('button', { name: t('auth.continue') }),
		] as const;

		await submit(form, 'elf-zeichen', 'elf-zeichen');
		await expect(await canvas.findByText(t('auth.password.tooShort'))).toBeVisible();

		await submit(form, 'ein-langes-Beispielpasswort', 'ein-anderes-Beispielpasswort');
		await expect(await canvas.findByText(t('auth.password.mismatch'))).toBeVisible();
		await expect(holder.fake.calls).not.toContain('createPassword');
	},
});

export const PasswordThenCode = meta.story({
	decorators: [applicationConfig(setup(BOARD_SETUP))],
	async play({ canvas }) {
		await fill(canvas.getByLabelText(t('auth.password.label')), 'ein-langes-Beispielpasswort');
		await fill(
			canvas.getByLabelText(t('auth.password.repeatLabel')),
			'ein-langes-Beispielpasswort',
		);
		await userEvent.click(canvas.getByRole('button', { name: t('auth.continue') }));

		await expect(await canvas.findByText('ABC2 DEF3 GHI4 JKL5')).toBeVisible();
		await expect(holder.fake.received['enableTotp']).toEqual(['ein-langes-Beispielpasswort']);

		await userEvent.type(canvas.getByLabelText(t('auth.codeLabel')), '123456');
		await userEvent.click(canvas.getByRole('button', { name: t('auth.confirm') }));
		await expect(
			await canvas.findByRole('heading', { name: t('auth.setup.done.heading') }),
		).toBeVisible();
	},
});

export const ResumeAfterPassword = meta.story({
	decorators: [
		applicationConfig(
			setup({ ...BOARD_SETUP, methods: { passkeys: 0, password: true, sso: [], totp: false } }),
		),
	],
	async play({ canvas }) {
		await expect(canvas.getByText(t('auth.password.resumeText'))).toBeVisible();
		await expect(canvas.getByLabelText(t('auth.password.label'))).toBeVisible();
		await expect(canvas.queryByLabelText(t('auth.password.repeatLabel'))).toBeNull();

		await userEvent.type(
			canvas.getByLabelText(t('auth.password.label')),
			'ein-langes-Beispielpasswort',
		);
		await userEvent.click(canvas.getByRole('button', { name: t('auth.continue') }));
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
		await userEvent.type(
			canvas.getByLabelText(t('auth.password.label')),
			'falsches-Beispielpasswort',
		);
		await userEvent.click(canvas.getByRole('button', { name: t('auth.continue') }));
		const alert = await canvas.findByRole('alert');
		await expect(alert).toHaveTextContent(t('auth.problem.invalidCredentials'));
		await waitFor(async () => expect(alert).toHaveFocus());
		await expect(canvas.getByLabelText(t('auth.password.label'))).toBeVisible();
	},
});

export const PasskeyFailed = meta.story({
	decorators: [
		applicationConfig(setup(BOARD_SETUP, { addPasskey: { code: 'cancelled', ok: false } })),
	],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('auth.setup.passkey.button') }));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('auth.problem.cancelled'));
	},
});

export const Done = meta.story({
	decorators: [applicationConfig(setup(BOARD_SETUP))],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('auth.setup.passkey.button') }));
		await expect(
			await canvas.findByRole('heading', { name: t('auth.setup.done.heading') }),
		).toBeVisible();
		// No name: the passkey plugin would put it into the credential (`AuthActions.addPasskey`).
		await expect(holder.fake.received['addPasskey']).toEqual([undefined]);
		await expect(canvas.getByText(t('auth.setup.done.text', DU))).toBeVisible();
		await expect(canvas.getByRole('button', { name: t('auth.setup.second.now') })).toBeVisible();
		await expect(canvas.getByRole('button', { name: t('auth.setup.second.later') })).toBeVisible();
	},
});
