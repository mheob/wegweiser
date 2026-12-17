/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, userEvent } from 'storybook/test';

import { SsoButtonsComponent } from '#/auth/sso-buttons';
import type { ScriptedAnswers } from '#/auth/testing/scripted-auth-actions';
import { ScriptedAuthActions, provideScripted } from '#/auth/testing/scripted-auth-actions';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const holder: { fake: ScriptedAuthActions } = { fake: new ScriptedAuthActions() };

/**
 * The providers of the component for a story.
 *
 * @param answers - The answers of the actions.
 * @returns The application config.
 */
function setup(answers: ScriptedAnswers = {}): ApplicationConfig {
	return { providers: [provideScripted(holder, answers)] };
}

const meta = preview.meta({
	// oxlint-disable-next-line typescript/strict-void-return -- Storybook binds the spy as the output handler
	args: { failed: fn() },
	component: SsoButtonsComponent,
	title: 'Auth/SSO buttons',
});

export const SignIn = meta.story({
	args: { mode: 'sign-in', providers: ['google', 'microsoft'] },
	decorators: [applicationConfig(setup())],
	async play({ args, canvas }) {
		await expect(canvas.getByRole('button', { name: t('auth.sso.signIn.google') })).toBeVisible();
		await expect(
			canvas.getByRole('button', { name: t('auth.sso.signIn.microsoft') }),
		).toBeVisible();

		await userEvent.click(canvas.getByRole('button', { name: t('auth.sso.signIn.microsoft') }));
		await expect(holder.fake.received['signInSocial']).toEqual(['microsoft']);
		await expect(args.failed).not.toHaveBeenCalled();
	},
});

export const LinkGoogleOnly = meta.story({
	args: { callbackPath: '/einstellungen/sicherheit', mode: 'link', providers: ['google'] },
	decorators: [applicationConfig(setup())],
	async play({ canvas }) {
		await expect(canvas.getByRole('button', { name: t('auth.sso.link.google') })).toBeVisible();
		await expect(canvas.queryByRole('button', { name: t('auth.sso.link.microsoft') })).toBeNull();

		await userEvent.click(canvas.getByRole('button', { name: t('auth.sso.link.google') }));
		await expect(holder.fake.received['linkSocial']).toEqual([
			['google', '/einstellungen/sicherheit'],
		]);
	},
});

export const LinkRefused = meta.story({
	args: { callbackPath: '/einstellungen/sicherheit', mode: 'link', providers: ['microsoft'] },
	decorators: [applicationConfig(setup({ linkSocial: { code: 'session_not_fresh', ok: false } }))],
	async play({ args, canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('auth.sso.link.microsoft') }));
		await expect(args.failed).toHaveBeenCalledWith('session_not_fresh');
		// The buttons work again after a failure.
		await expect(
			canvas.getByRole('button', { name: t('auth.sso.link.microsoft') }),
		).toHaveAttribute('aria-disabled', 'false');
	},
});
