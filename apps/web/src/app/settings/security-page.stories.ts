/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { inject, provideAppInitializer } from '@angular/core';
import { applicationConfig } from '@storybook/angular-vite';
import type { MeResponse, SsoProvider } from '@wegweiser/shared';
import { formatBerlinDate } from '@wegweiser/shared';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideSsoOptions } from '#/auth/testing/fake-sso-options';
import type { ScriptedAnswers } from '#/auth/testing/scripted-auth-actions';
import { ScriptedAuthActions, provideScripted } from '#/auth/testing/scripted-auth-actions';
import { provideQuery } from '#/auth/testing/stub-route';
import { I18n } from '#/i18n/i18n';
import { SecurityPage } from '#/settings/security-page';
import preview from '#storybook/preview';
import { storyLanguage, t } from '#storybook/translate';

// Registered without a name, as the app does: the list names a passkey by its day.
const PASSKEY = { createdAt: new Date('2026-12-16T12:00:00Z'), id: 'passkey-1' };
const SECOND_PASSKEY = { createdAt: new Date('2026-12-20T12:00:00Z'), id: 'passkey-2' };

/**
 * @param passkey - An example passkey.
 * @returns The name the list shows for it, in the language of the story.
 */
function nameOf(passkey: { readonly createdAt: Date }): string {
	return t('common.passkeyName', { date: formatBerlinDate(passkey.createdAt, storyLanguage()) });
}

/** The board is addressed with `du`: the example person of most stories is `BOARD_ME`. */
const DU = { form: 'du' } as const;

/**
 * @param passkey - An example passkey.
 * @returns The line under its name, in the language of the story.
 */
function createdOn(passkey: { readonly createdAt: Date }): string {
	return t('security.passkeys.createdOn', {
		date: formatBerlinDate(passkey.createdAt, storyLanguage()),
	});
}

const holder: { fake: ScriptedAuthActions } = { fake: new ScriptedAuthActions() };

/** What a story changes besides the person and the passkeys. */
interface PageOptions {
	/** The answers of the actions. Default: success. */
	readonly answers?: ScriptedAnswers;
	/** The SSO providers the API names. Default: none. */
	readonly providers?: readonly SsoProvider[];
	/** The query the page was opened with. Default: none. */
	readonly query?: Readonly<Record<string, string>>;
}

/**
 * The providers of the page for a story.
 *
 * @param me - The signed-in person.
 * @param passkeys - The passkeys the person has.
 * @param page - The answers, the SSO providers and the query.
 * @returns The application config.
 */
function setup(
	me: MeResponse,
	passkeys: readonly (typeof PASSKEY)[],
	page: PageOptions = {},
): ApplicationConfig {
	return {
		providers: [
			provideScripted(holder, page.answers, passkeys),
			provideFakeSession(me),
			provideQuery(page.query),
			provideSsoOptions(page.providers),
			// The story does not run the locale applier, which would also switch the language.
			provideAppInitializer(() => {
				inject(I18n).setForm(me.formOfAddress);
			}),
		],
	};
}

/** A person with a passkey and a linked Google account. */
const WITH_GOOGLE: MeResponse = {
	...BOARD_ME,
	methods: { passkeys: 1, password: false, sso: ['google'], totp: false },
};

/** A person whose only way in is the linked Google account. */
const ONLY_GOOGLE: MeResponse = {
	...BOARD_ME,
	methods: { passkeys: 0, password: false, sso: ['google'], totp: false },
};

const meta = preview.meta({
	component: SecurityPage,
	title: 'Settings/Security page',
});

export const OnePasskey = meta.story({
	decorators: [applicationConfig(setup(BOARD_ME, [PASSKEY]))],
	async play({ canvas }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: t('security.heading') }),
		).toBeVisible();
		await expect(await canvas.findByText(nameOf(PASSKEY))).toBeVisible();
		await expect(canvas.getByText(createdOn(PASSKEY))).toBeVisible();
		await expect(canvas.getByText(t('security.oneMethodHint', DU))).toBeVisible();
		await expect(canvas.getByText(t('security.password.stateOff'))).toBeVisible();
		// Without configured providers and linked accounts, no section for them.
		await expect(canvas.queryByRole('heading', { name: t('security.sso.heading') })).toBeNull();
	},
});

export const SsoLinked = meta.story({
	decorators: [
		applicationConfig(setup(WITH_GOOGLE, [PASSKEY], { providers: ['google', 'microsoft'] })),
	],
	async play({ canvas }) {
		const section = within(await canvas.findByRole('region', { name: t('security.sso.heading') }));
		await expect(section.getByText('Google')).toBeVisible();
		await expect(section.getByRole('button', { name: t('security.sso.unlink') })).toBeVisible();
		await expect(section.getByRole('button', { name: 'Microsoft-Konto verknüpfen' })).toBeVisible();
		await expect(section.queryByRole('button', { name: 'Google-Konto verknüpfen' })).toBeNull();
	},
});

export const SsoUnlink = meta.story({
	decorators: [applicationConfig(setup(WITH_GOOGLE, [PASSKEY], { providers: ['google'] }))],
	async play({ canvas }) {
		const section = within(await canvas.findByRole('region', { name: t('security.sso.heading') }));
		await userEvent.click(section.getByRole('button', { name: t('security.sso.unlink') }));
		await expect(await canvas.findByText(t('security.status.unlinked'))).toBeVisible();
		await expect(holder.fake.received['unlinkSocial']).toEqual(['google']);
	},
});

export const SsoLastMethod = meta.story({
	decorators: [
		applicationConfig(
			setup(ONLY_GOOGLE, [], {
				answers: { unlinkSocial: { code: 'last_sign_in_method', ok: false } },
				providers: ['google'],
			}),
		),
	],
	async play({ canvas }) {
		const section = within(await canvas.findByRole('region', { name: t('security.sso.heading') }));
		await userEvent.click(section.getByRole('button', { name: t('security.sso.unlink') }));
		const alert = await canvas.findByRole('alert');
		await expect(alert).toHaveTextContent(
			'Das ist der letzte Zugang. Bitte zuerst einen anderen einrichten.',
		);
		await waitFor(async () => expect(alert).toHaveFocus());
	},
});

export const SsoNotLinkedYet = meta.story({
	decorators: [applicationConfig(setup(BOARD_ME, [PASSKEY], { providers: ['google'] }))],
	async play({ canvas }) {
		const section = within(await canvas.findByRole('region', { name: t('security.sso.heading') }));
		await expect(section.getByText(t('security.sso.none'))).toBeVisible();
		await userEvent.click(section.getByRole('button', { name: 'Google-Konto verknüpfen' }));
		await expect(holder.fake.received['linkSocial']).toEqual([
			['google', '/einstellungen/sicherheit'],
		]);
	},
});

export const SsoLinkRefused = meta.story({
	decorators: [
		applicationConfig(
			setup(BOARD_ME, [PASSKEY], {
				answers: { linkSocial: { code: 'session_not_fresh', ok: false } },
				providers: ['google'],
			}),
		),
	],
	async play({ canvas }) {
		await userEvent.click(await canvas.findByRole('button', { name: 'Google-Konto verknüpfen' }));
		const alert = await canvas.findByRole('alert');
		await expect(alert).toHaveTextContent('Bitte zur Sicherheit erst ab- und wieder anmelden.');
		await waitFor(async () => expect(alert).toHaveFocus());
	},
});

export const SsoLinkFailed = meta.story({
	decorators: [
		applicationConfig(
			setup(BOARD_ME, [PASSKEY], { providers: ['google'], query: { fehler: 'sso' } }),
		),
	],
	async play({ canvas }) {
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			'Das Konto ließ sich nicht verknüpfen. Vielleicht ist es schon mit einem anderen Zugang verknüpft.',
		);
	},
});

export const SsoJustLinked = meta.story({
	decorators: [
		applicationConfig(
			setup(WITH_GOOGLE, [PASSKEY], { providers: ['google'], query: { verknuepft: '1' } }),
		),
	],
	async play({ canvas }) {
		await expect(await canvas.findByRole('status')).toHaveTextContent(t('security.status.linked'));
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
		await expect(await canvas.findByText(nameOf(SECOND_PASSKEY))).toBeVisible();
		await expect(canvas.queryByText(t('security.oneMethodHint', DU))).toBeNull();
		await expect(
			canvas.getAllByRole('button', { name: t('security.passkeys.remove') }),
		).toHaveLength(2);
	},
});

export const LastMethod = meta.story({
	decorators: [
		applicationConfig(
			setup(BOARD_ME, [PASSKEY], {
				answers: { deletePasskey: { code: 'last_sign_in_method', ok: false } },
			}),
		),
	],
	async play({ canvas }) {
		await userEvent.click(
			await canvas.findByRole('button', { name: t('security.passkeys.remove') }),
		);
		const dialog = await canvas.findByRole('dialog');
		await userEvent.click(
			within(dialog).getByRole('button', { name: t('security.passkeyDialog.confirm') }),
		);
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
		const name = await canvas.findByText(nameOf(SECOND_PASSKEY));
		const row = name.closest('li');
		if (row === null) throw new Error('row missing');
		await userEvent.click(within(row).getByRole('button', { name: t('security.passkeys.remove') }));
		const dialog = within(await canvas.findByRole('dialog'));
		const consequence = t('security.passkeyDialog.text', { ...DU, name: nameOf(SECOND_PASSKEY) });
		await expect(dialog.getByText(consequence)).toBeVisible();
		await userEvent.click(
			dialog.getByRole('button', { name: t('security.passkeyDialog.confirm') }),
		);
		await expect(await canvas.findByText(t('security.status.passkeyRemoved'))).toBeVisible();
		await waitFor(async () => expect(canvas.queryByText(nameOf(SECOND_PASSKEY))).toBeNull());
	},
});

export const AddPasskey = meta.story({
	decorators: [applicationConfig(setup(BOARD_ME, [PASSKEY]))],
	async play({ canvas }) {
		await userEvent.click(await canvas.findByRole('button', { name: t('security.passkeys.add') }));
		await expect(await canvas.findByText(t('security.status.passkeyAdded'))).toBeVisible();
		// No name: the passkey plugin would put it into the credential (`AuthActions.addPasskey`).
		await expect(holder.fake.received['addPasskey']).toEqual([undefined]);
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
		await expect(await canvas.findByText(t('security.password.stateOn'))).toBeVisible();
		await expect(canvas.getByRole('button', { name: t('security.password.change') })).toBeVisible();

		await userEvent.click(canvas.getByRole('button', { name: t('security.password.change') }));
		await userEvent.type(
			canvas.getByLabelText(t('security.password.currentLabel')),
			'ein-langes-Beispielpasswort',
		);
		await userEvent.type(
			canvas.getByLabelText(t('security.password.newLabel')),
			'ein-neues-Beispielpasswort',
		);
		await userEvent.click(canvas.getByRole('button', { name: t('security.password.save') }));
		await expect(await canvas.findByText(t('security.status.passwordChanged'))).toBeVisible();
		await expect(holder.fake.received['changePassword']).toEqual(['ein-langes-Beispielpasswort']);
	},
});

export const RemovePassword = meta.story({
	decorators: [
		applicationConfig(
			setup(
				{ ...BOARD_ME, methods: { passkeys: 1, password: true, sso: [], totp: true } },
				[PASSKEY],
				{ answers: { disableTotp: { code: 'invalid_credentials', ok: false } } },
			),
		),
	],
	async play({ canvas }) {
		const section = within(
			await canvas.findByRole('region', { name: t('security.password.heading') }),
		);
		await userEvent.click(section.getByRole('button', { name: t('security.password.remove') }));
		const dialog = within(await canvas.findByRole('dialog'));
		await expect(dialog.getByText(t('security.passwordDialog.text'))).toBeVisible();
		await userEvent.type(
			dialog.getByLabelText(t('security.passwordDialog.passwordLabel')),
			'falsches-Beispielpasswort',
		);
		await userEvent.click(
			dialog.getByRole('button', { name: t('security.passwordDialog.confirm') }),
		);
		await expect(await dialog.findByRole('alert')).toHaveTextContent('Das Passwort stimmt nicht.');
		await expect(holder.fake.received['disableTotp']).toEqual(['falsches-Beispielpasswort']);
	},
});

export const SetUpPasswordHere = meta.story({
	decorators: [applicationConfig(setup(BOARD_ME, [PASSKEY]))],
	async play({ canvas }) {
		await userEvent.click(
			await canvas.findByRole('button', { name: t('security.password.setUp') }),
		);
		await expect(canvas.getByLabelText('Passwort wiederholen')).toBeVisible();
	},
});

export const SetUpPasswordRefused = meta.story({
	decorators: [
		applicationConfig(
			setup(BOARD_ME, [PASSKEY], {
				answers: { createPassword: { code: 'session_not_fresh', ok: false } },
			}),
		),
	],
	async play({ canvas }) {
		const section = within(
			await canvas.findByRole('region', { name: t('security.password.heading') }),
		);
		await userEvent.click(section.getByRole('button', { name: t('security.password.setUp') }));
		await userEvent.type(section.getByLabelText('Passwort'), 'ein-langes-Beispielpasswort');
		await userEvent.type(
			section.getByLabelText('Passwort wiederholen'),
			'ein-langes-Beispielpasswort',
		);
		await userEvent.click(section.getByRole('button', { name: 'Weiter' }));
		// Here the person can sign out and in again: not the setup page's text.
		await expect(await section.findByRole('alert')).toHaveTextContent(
			'Bitte zur Sicherheit erst ab- und wieder anmelden.',
		);
	},
});

export const SignOutElsewhere = meta.story({
	decorators: [applicationConfig(setup(BOARD_ME, [PASSKEY]))],
	async play({ canvas }) {
		await userEvent.click(
			await canvas.findByRole('button', { name: t('security.devices.revokeOthers') }),
		);
		await expect(await canvas.findByText(t('security.status.revokedOthers'))).toBeVisible();
		await expect(holder.fake.calls).toContain('revokeOtherSessions');
	},
});
