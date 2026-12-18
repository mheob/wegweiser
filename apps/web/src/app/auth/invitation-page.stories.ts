/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { Router } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';

import type { AuthResult } from '#/auth/auth-actions';
import { AuthActions } from '#/auth/auth-actions';
import { InvitationPage } from '#/auth/invitation-page';
import { SessionStore } from '#/auth/session-store';
import { FakeAuthActions } from '#/auth/testing/fake-auth-actions';
import { StubRouter } from '#/auth/testing/stub-router';
import { StubSessionStore } from '#/auth/testing/stub-session-store';
import { expectSwitchToTheOtherLanguage } from '#/i18n/testing/switch-language';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** A well-formed token of 43 characters, invented. */
const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789_-ABCDE';

/** A fake that records the tokens it is asked to accept. */
class InvitationFake extends FakeAuthActions {
	public readonly tokens: string[] = [];

	public constructor(private readonly answerToAccept: AuthResult) {
		super();
	}

	public override async acceptInvitation(token?: string): Promise<AuthResult> {
		await Promise.resolve();
		this.calls.push('acceptInvitation');
		this.tokens.push(String(token));
		return this.answerToAccept;
	}
}

/** The fake the page of the running story got. */
const latest: { fake: InvitationFake } = {
	fake: new InvitationFake({ ok: true, value: undefined }),
};

const current = (): InvitationFake => latest.fake;

/**
 * The providers of the page for a story.
 *
 * @param answer - The answer to accepting the invitation.
 * @returns The application config.
 */
function setup(answer: AuthResult): ApplicationConfig {
	return {
		providers: [
			// A fresh fake per render, so a story only sees its own calls.
			{
				provide: AuthActions,
				useFactory: () => {
					const fake = new InvitationFake(answer);
					latest.fake = fake;
					return fake;
				},
			},
			{ provide: SessionStore, useClass: StubSessionStore },
			{ provide: Router, useClass: StubRouter },
		],
	};
}

/**
 * Sets the fragment of the story's URL before the page renders; the page reads and removes it.
 *
 * @param fragment - The fragment with `#`, or an empty string.
 */
function setFragment(fragment: string): void {
	history.replaceState(null, '', `${location.pathname}${location.search}${fragment}`);
}

const meta = preview.meta({
	component: InvitationPage,
	title: 'Auth/Invitation page',
});

export const WithToken = meta.story({
	beforeEach() {
		setFragment(`#${TOKEN}`);
	},
	decorators: [applicationConfig(setup({ ok: true, value: undefined }))],
	async play({ canvas }) {
		await expect(
			canvas.getByRole('heading', { name: t('auth.invitation.welcome.heading') }),
		).toBeVisible();
		await expect(current().calls).toEqual([]);
		await expect(location.hash).toBe('');
		await userEvent.click(canvas.getByRole('button', { name: t('auth.invitation.accept') }));
		await waitFor(async () => expect(current().calls).toEqual(['acceptInvitation']));
		await expect(current().tokens).toEqual([TOKEN]);
	},
});

export const LanguageSwitch = meta.story({
	beforeEach() {
		setFragment(`#${TOKEN}`);
	},
	decorators: [applicationConfig(setup({ ok: true, value: undefined }))],
	async play({ canvas, canvasElement }) {
		await expect(canvas.getByRole('group', { name: t('settings.language.legend') })).toBeVisible();
		await expectSwitchToTheOtherLanguage(canvasElement, 'auth.invitation.welcome.heading');
		// Switching the language does not accept the invitation.
		await expect(current().calls).toEqual([]);
	},
});

export const UsedLink = meta.story({
	beforeEach() {
		setFragment(`#${TOKEN}`);
	},
	decorators: [applicationConfig(setup({ code: 'invitation_invalid', ok: false }))],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('auth.invitation.accept') }));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			t('auth.invitation.problem.invalid'),
		);
	},
});

export const IncompleteLink = meta.story({
	beforeEach() {
		setFragment('');
	},
	decorators: [applicationConfig(setup({ ok: true, value: undefined }))],
	async play({ canvas }) {
		await expect(canvas.getByRole('alert')).toHaveTextContent(
			t('auth.invitation.problem.incomplete'),
		);
		await expect(canvas.queryByRole('button', { name: t('auth.invitation.accept') })).toBeNull();
		await expect(current().calls).toEqual([]);
	},
});
