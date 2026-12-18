/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, mocked, userEvent, within } from 'storybook/test';

import { OFFERED_LOCALES_TOKEN } from '#/i18n/offered-locales';
import { PersonDialogComponent } from '#/people/person-dialog';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({
	// oxlint-disable-next-line typescript/strict-void-return -- Storybook binds the spies as output handlers
	args: { dismissed: fn(), submitted: fn() },
	component: PersonDialogComponent,
	title: 'People/Person dialog',
});

export const InviteValidation = meta.story({
	args: { mode: 'invite' },
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.click(dialog.getByRole('button', { name: t('people.dialog.inviteAction') }));
		await expect(dialog.getByText(t('people.dialog.nameError'))).toBeVisible();
		await expect(dialog.getByText(t('people.dialog.emailError'))).toBeVisible();
		await expect(dialog.getByText(t('people.dialog.rolesError'))).toBeVisible();
		await expect(args.submitted).not.toHaveBeenCalled();
	},
});

export const InviteFlow = meta.story({
	args: { mode: 'invite' },
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		await expect(dialog.getAllByRole('checkbox')).toHaveLength(6);
		await userEvent.type(dialog.getByLabelText(t('people.dialog.nameLabel')), '  Erika Beispiel ');
		await userEvent.type(
			dialog.getByLabelText(t('people.dialog.emailLabel')),
			' Erika@Example.org ',
		);
		await userEvent.click(dialog.getByRole('checkbox', { name: t('roles.board') }));
		await userEvent.click(dialog.getByRole('button', { name: t('people.dialog.inviteAction') }));
		// German is picked until the admin picks another language.
		await expect(args.submitted).toHaveBeenCalledWith({
			email: 'erika@example.org',
			locale: 'de',
			name: 'Erika Beispiel',
			roles: ['board'],
		});
	},
});

export const InviteSendsThePickedLanguage = meta.story({
	args: { mode: 'invite' },
	decorators: [
		applicationConfig({ providers: [{ provide: OFFERED_LOCALES_TOKEN, useValue: ['de', 'en'] }] }),
	],
	name: 'invite sends the picked language',
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		await expect(dialog.getByRole('group', { name: t('settings.language.legend') })).toBeVisible();
		await userEvent.type(dialog.getByLabelText(t('people.dialog.nameLabel')), 'Erika Beispiel');
		await userEvent.type(dialog.getByLabelText(t('people.dialog.emailLabel')), 'erika@example.org');
		await userEvent.click(dialog.getByRole('checkbox', { name: t('roles.board') }));
		await userEvent.click(dialog.getByRole('radio', { name: 'English' }));
		await userEvent.click(dialog.getByRole('button', { name: t('people.dialog.inviteAction') }));
		await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
			email: 'erika@example.org',
			locale: 'en',
			name: 'Erika Beispiel',
			roles: ['board'],
		});
	},
});

export const InviteSendsNoLanguageWhenOnlyGermanIsOffered = meta.story({
	args: { mode: 'invite' },
	decorators: [
		applicationConfig({ providers: [{ provide: OFFERED_LOCALES_TOKEN, useValue: ['de'] }] }),
	],
	name: 'invite sends no language when only German is offered',
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		await expect(dialog.queryByRole('radio')).toBeNull();
		await userEvent.type(dialog.getByLabelText(t('people.dialog.nameLabel')), 'Erika Beispiel');
		await userEvent.type(dialog.getByLabelText(t('people.dialog.emailLabel')), 'erika@example.org');
		await userEvent.click(dialog.getByRole('checkbox', { name: t('roles.board') }));
		await userEvent.click(dialog.getByRole('button', { name: t('people.dialog.inviteAction') }));
		await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
			email: 'erika@example.org',
			name: 'Erika Beispiel',
			roles: ['board'],
		});
		// toHaveBeenCalledExactlyOnceWith cannot tell an absent key from an undefined one.
		await expect(mocked(args.submitted).mock.calls[0]?.[0]).not.toHaveProperty('locale');
	},
});

export const RolesMode = meta.story({
	args: { mode: 'roles', name: 'Max Muster', roles: ['property_management'] },
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		await expect(
			dialog.getByRole('heading', { name: t('people.dialog.rolesTitle', { name: 'Max Muster' }) }),
		).toBeVisible();
		await expect(dialog.queryByLabelText(t('people.dialog.nameLabel'))).toBeNull();
		await expect(dialog.queryByLabelText(t('people.dialog.emailLabel'))).toBeNull();
		await expect(
			dialog.getByRole('checkbox', { name: t('roles.property_management') }),
		).toBeChecked();

		await userEvent.click(dialog.getByRole('checkbox', { name: t('roles.owner') }));
		await userEvent.click(dialog.getByRole('button', { name: t('people.dialog.saveAction') }));
		await expect(args.submitted).toHaveBeenCalledWith({ roles: ['property_management', 'owner'] });
	},
});

export const RolesValidation = meta.story({
	args: { mode: 'roles', name: 'Max Muster', roles: ['property_management'] },
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.click(dialog.getByRole('checkbox', { name: t('roles.property_management') }));
		await userEvent.click(dialog.getByRole('button', { name: t('people.dialog.saveAction') }));
		await expect(dialog.getByText(t('people.dialog.rolesError'))).toBeVisible();
		await expect(args.submitted).not.toHaveBeenCalled();
	},
});

export const WithProblem = meta.story({
	// The dialog shows the text it is given; the page translates the refusal.
	args: { mode: 'invite', problem: 'The text the page gives it.' },
	async play({ canvas }) {
		await expect(await canvas.findByRole('alert')).toHaveTextContent('The text the page gives it.');
	},
});
