/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { expect, fn, userEvent, within } from 'storybook/test';

import { PersonDialogComponent } from '#/people/person-dialog';
import preview from '#storybook/preview';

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
		await userEvent.click(dialog.getByRole('button', { name: 'Einladen' }));
		await expect(dialog.getByText('Bitte einen Namen eingeben.')).toBeVisible();
		await expect(dialog.getByText('Bitte eine gültige E-Mail-Adresse eingeben.')).toBeVisible();
		await expect(dialog.getByText('Bitte mindestens eine Rolle wählen.')).toBeVisible();
		await expect(args.submitted).not.toHaveBeenCalled();
	},
});

export const InviteFlow = meta.story({
	args: { mode: 'invite' },
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		await expect(dialog.getAllByRole('checkbox')).toHaveLength(6);
		await userEvent.type(dialog.getByLabelText('Name'), '  Erika Beispiel ');
		await userEvent.type(dialog.getByLabelText('E-Mail-Adresse'), ' Erika@Example.org ');
		await userEvent.click(dialog.getByRole('checkbox', { name: 'Beirat' }));
		await userEvent.click(dialog.getByRole('button', { name: 'Einladen' }));
		await expect(args.submitted).toHaveBeenCalledWith({
			email: 'erika@example.org',
			name: 'Erika Beispiel',
			roles: ['board'],
		});
	},
});

export const RolesMode = meta.story({
	args: { mode: 'roles', name: 'Max Muster', roles: ['property_management'] },
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		await expect(dialog.getByRole('heading', { name: 'Rollen von Max Muster' })).toBeVisible();
		await expect(dialog.queryByLabelText('Name')).toBeNull();
		await expect(dialog.queryByLabelText('E-Mail-Adresse')).toBeNull();
		await expect(dialog.getByRole('checkbox', { name: 'Hausverwaltung' })).toBeChecked();

		await userEvent.click(dialog.getByRole('checkbox', { name: 'Eigentümer' }));
		await userEvent.click(dialog.getByRole('button', { name: 'Speichern' }));
		await expect(args.submitted).toHaveBeenCalledWith({ roles: ['property_management', 'owner'] });
	},
});

export const RolesValidation = meta.story({
	args: { mode: 'roles', name: 'Max Muster', roles: ['property_management'] },
	async play({ args, canvas }) {
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.click(dialog.getByRole('checkbox', { name: 'Hausverwaltung' }));
		await userEvent.click(dialog.getByRole('button', { name: 'Speichern' }));
		await expect(dialog.getByText('Bitte mindestens eine Rolle wählen.')).toBeVisible();
		await expect(args.submitted).not.toHaveBeenCalled();
	},
});

export const WithProblem = meta.story({
	args: { mode: 'invite', problem: 'Für diese E-Mail-Adresse gibt es schon einen Zugang.' },
	async play({ canvas }) {
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			'Für diese E-Mail-Adresse gibt es schon einen Zugang.',
		);
	},
});
