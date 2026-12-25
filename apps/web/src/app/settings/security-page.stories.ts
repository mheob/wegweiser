/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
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

/**
 * The result of an action is announced only by a live region that was there before its text, and the
 * focus must not fall back to the page.
 *
 * @param region - The live region, found before the action.
 * @param text - The expected message.
 */
async function expectResult(region: HTMLElement, text: string): Promise<void> {
	await waitFor(async () => expect(region).toHaveTextContent(text));
	await waitFor(async () => expect(region).toHaveFocus());
}

/**
 * Notes what the first of the dialogs holds at the moment it opens: an empty dialog is what a screen
 * reader would read.
 *
 * @param dialogs - The dialogs of the page.
 * @returns The text, filled when the dialog opens.
 */
function watchOpening(dialogs: readonly HTMLDialogElement[]): { text: string } {
	const opened = { text: '' };
	for (const dialog of dialogs.slice(0, 1)) {
		const showModal = dialog.showModal.bind(dialog);
		dialog.showModal = () => {
			opened.text = dialog.textContent;
			showModal();
		};
	}
	return opened;
}

/**
 * @param name - The name of a passkey, being looked up.
 * @returns Its row in the list.
 */
async function rowOf(name: Promise<HTMLElement>): Promise<HTMLElement> {
	const element = await name;
	const row = element.closest('li');
	if (row === null) throw new Error('row missing');
	return row;
}

/**
 * @param found - The dialog, being looked up.
 * @param text - What it asks.
 * @param opened - What it held when it opened.
 * @returns The dialog, which held that text from the start.
 */
async function openDialog(
	found: Promise<HTMLElement>,
	text: string,
	opened: { readonly text: string },
): Promise<HTMLElement> {
	const dialog = await found;
	await expect(within(dialog).getByText(text)).toBeVisible();
	await expect(opened.text).toContain(text);
	return dialog;
}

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
		await expect(canvas.getByText(t('security.oneMethodHint'))).toBeVisible();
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
		await expect(section.getByText(t('auth.sso.provider.google'))).toBeVisible();
		await expect(section.getByRole('button', { name: t('security.sso.unlink') })).toBeVisible();
		await expect(section.getByRole('button', { name: t('auth.sso.link.microsoft') })).toBeVisible();
		await expect(section.queryByRole('button', { name: t('auth.sso.link.google') })).toBeNull();
	},
});

export const SsoUnlink = meta.story({
	decorators: [applicationConfig(setup(WITH_GOOGLE, [PASSKEY], { providers: ['google'] }))],
	async play({ canvas }) {
		const section = within(await canvas.findByRole('region', { name: t('security.sso.heading') }));
		const result = canvas.getByRole('status');
		await userEvent.click(section.getByRole('button', { name: t('security.sso.unlink') }));
		await expectResult(result, t('security.status.unlinked'));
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
		await expect(alert).toHaveTextContent(t('auth.problem.lastSignInMethod'));
		await waitFor(async () => expect(alert).toHaveFocus());
	},
});

export const SsoNotLinkedYet = meta.story({
	decorators: [applicationConfig(setup(BOARD_ME, [PASSKEY], { providers: ['google'] }))],
	async play({ canvas }) {
		const section = within(await canvas.findByRole('region', { name: t('security.sso.heading') }));
		await expect(section.getByText(t('security.sso.none'))).toBeVisible();
		await userEvent.click(section.getByRole('button', { name: t('auth.sso.link.google') }));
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
		await userEvent.click(await canvas.findByRole('button', { name: t('auth.sso.link.google') }));
		const alert = await canvas.findByRole('alert');
		await expect(alert).toHaveTextContent(t('auth.problem.sessionNotFresh'));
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
		const alert = await canvas.findByRole('alert');
		await expect(alert).toHaveTextContent(t('auth.problem.linkFailed'));
		await waitFor(async () => expect(alert).toHaveFocus());
	},
});

export const SsoJustLinked = meta.story({
	decorators: [
		applicationConfig(
			setup(WITH_GOOGLE, [PASSKEY], { providers: ['google'], query: { verknuepft: '1' } }),
		),
	],
	async play({ canvas }) {
		await expectResult(await canvas.findByRole('status'), t('security.status.linked'));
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
		await expect(canvas.queryByText(t('security.oneMethodHint'))).toBeNull();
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
			t('auth.problem.lastSignInMethod'),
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
		const row = await rowOf(canvas.findByText(nameOf(SECOND_PASSKEY)));
		const result = canvas.getByRole('status');
		const opened = watchOpening(canvas.getAllByRole<HTMLDialogElement>('dialog', { hidden: true }));
		await userEvent.click(within(row).getByRole('button', { name: t('security.passkeys.remove') }));
		const consequence = t('security.passkeyDialog.text', { name: nameOf(SECOND_PASSKEY) });
		const dialog = within(await openDialog(canvas.findByRole('dialog'), consequence, opened));
		await userEvent.click(
			dialog.getByRole('button', { name: t('security.passkeyDialog.confirm') }),
		);
		await expectResult(result, t('security.status.passkeyRemoved'));
		await waitFor(async () => expect(canvas.queryByText(nameOf(SECOND_PASSKEY))).toBeNull());
	},
});

export const AddPasskey = meta.story({
	decorators: [applicationConfig(setup(BOARD_ME, [PASSKEY]))],
	async play({ canvas }) {
		const result = canvas.getByRole('status');
		await userEvent.click(await canvas.findByRole('button', { name: t('security.passkeys.add') }));
		await expectResult(result, t('security.status.passkeyAdded'));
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

		const result = canvas.getByRole('status');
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
		await expectResult(result, t('security.status.passwordChanged'));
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
		const alert = await dialog.findByRole('alert');
		await expect(alert).toHaveTextContent(t('auth.problem.invalidCredentials'));
		await waitFor(async () => expect(alert).toHaveFocus());
		await expect(holder.fake.received['disableTotp']).toEqual(['falsches-Beispielpasswort']);
	},
});

export const SetUpPasswordHere = meta.story({
	decorators: [applicationConfig(setup(BOARD_ME, [PASSKEY]))],
	async play({ canvas }) {
		await userEvent.click(
			await canvas.findByRole('button', { name: t('security.password.setUp') }),
		);
		await expect(canvas.getByLabelText(t('auth.password.repeatLabel'))).toBeVisible();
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
		await userEvent.type(
			section.getByLabelText(t('auth.password.label')),
			'ein-langes-Beispielpasswort',
		);
		await userEvent.type(
			section.getByLabelText(t('auth.password.repeatLabel')),
			'ein-langes-Beispielpasswort',
		);
		await userEvent.click(section.getByRole('button', { name: t('auth.continue') }));
		// Here the person can sign out and in again: not the setup page's text.
		await expect(await section.findByRole('alert')).toHaveTextContent(
			t('auth.problem.sessionNotFresh'),
		);
	},
});

export const SignOutElsewhere = meta.story({
	decorators: [applicationConfig(setup(BOARD_ME, [PASSKEY]))],
	async play({ canvas }) {
		const result = canvas.getByRole('status');
		await userEvent.click(
			await canvas.findByRole('button', { name: t('security.devices.revokeOthers') }),
		);
		await expectResult(result, t('security.status.revokedOthers'));
		await expect(holder.fake.calls).toContain('revokeOtherSessions');
	},
});
