/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { applicationConfig } from '@storybook/angular-vite';
import type { MeResponse, Person, PersonListResponse } from '@wegweiser/shared';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { PeoplePage } from '#/people/people-page';
import type { FakePeopleApi, PeopleAnswers } from '#/people/testing/fake-people-api';
import { providePeople } from '#/people/testing/fake-people-api';
import preview from '#storybook/preview';

const MAX_ID = '5d2f6a0c-8a3e-4b6e-8f0a-2b1c9d7e4f22';
const PAULA_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

/** The signed-in admin is Erika Beispiel, who is Beirat as well. */
const ME: MeResponse = {
	...ADMIN_ME,
	id: BOARD_ME.id,
	name: 'Erika Beispiel',
	roles: ['admin', 'board'],
};

const MAX: Person = {
	email: 'max@example.org',
	id: MAX_ID,
	invitationExpiresAt: '2027-01-08T10:00:00.000Z',
	locale: 'de',
	name: 'Max Muster',
	roles: ['property_management'],
	state: 'setup_open',
};

const LIST: PersonListResponse = {
	people: [
		{
			email: 'erika@example.org',
			id: BOARD_ME.id,
			invitationExpiresAt: null,
			locale: 'de',
			name: 'Erika Beispiel',
			roles: ['admin', 'board'],
			state: 'active',
		},
		MAX,
		{
			email: 'paula@example.org',
			id: PAULA_ID,
			invitationExpiresAt: null,
			locale: 'de',
			name: 'Paula Probe',
			roles: ['board'],
			state: 'deactivated',
		},
	],
};

const holder: { fake: FakePeopleApi | null } = { fake: null };

/**
 * The providers of the page for a story.
 *
 * @param answers - The answers of the changes.
 * @param list - The people the page shows.
 * @returns The application config.
 */
function setup(answers: PeopleAnswers = {}, list: PersonListResponse = LIST): ApplicationConfig {
	const people = providePeople(list, answers, (fake) => {
		holder.fake = fake;
	});
	return { providers: [people, provideFakeSession(ME)] };
}

/**
 * @param canvasElement - The root of the story.
 * @param name - The name of the person.
 * @returns The row of that person.
 */
function rowOf(canvasElement: HTMLElement, name: string): HTMLElement {
	const row = within(canvasElement).getByRole('rowheader', { name }).closest('tr');
	if (row === null) throw new Error(`row of ${name} missing`);
	return row;
}

const meta = preview.meta({
	component: PeoplePage,
	title: 'People/People page',
});

export const List = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		await expect(canvas.getByRole('heading', { level: 1, name: 'Personen' })).toBeVisible();
		await expect(canvas.getByRole('button', { name: 'Person einladen' })).toBeVisible();
		await Promise.all(
			['Name', 'E-Mail', 'Rollen', 'Stand'].map(async (name) =>
				expect(canvas.getByRole('columnheader', { name })).toBeVisible(),
			),
		);

		const erika = within(rowOf(canvasElement, 'Erika Beispiel'));
		await expect(erika.getByText('Beirat')).toBeVisible();
		await expect(erika.getByText('Admin')).toBeVisible();
		await expect(erika.getByText('erika@example.org')).toBeVisible();
		await expect(
			within(rowOf(canvasElement, 'Max Muster')).getByText('Hausverwaltung'),
		).toBeVisible();
	},
});

export const StatusWithIconAndWord = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvasElement }) {
		const states = [
			['Erika Beispiel', 'Aktiv', 'check-circle'],
			['Max Muster', 'Einladung offen bis 08.01.2027', 'hourglass'],
			['Paula Probe', 'Deaktiviert', 'x-circle'],
		] as const;
		await Promise.all(
			states.map(async ([name, text, icon]) => {
				const chip = within(rowOf(canvasElement, name)).getByText(text);
				await expect(chip).toBeVisible();
				await expect(chip.querySelector('use')).toHaveAttribute('href', `icons.svg#${icon}`);
			}),
		);
	},
});

export const SetupOpenWithoutLink = meta.story({
	decorators: [
		applicationConfig(
			setup(
				{},
				{
					people: [{ ...MAX, invitationExpiresAt: null }],
				},
			),
		),
	],
	async play({ canvasElement }) {
		const chip = within(rowOf(canvasElement, 'Max Muster')).getByText('Einrichtung offen');
		await expect(chip).toBeVisible();
		await expect(chip.querySelector('use')).toHaveAttribute('href', 'icons.svg#circle-dashed');
	},
});

export const OwnRowActions = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvasElement }) {
		// The signed-in person's own row only offers the roles.
		const own = within(rowOf(canvasElement, 'Erika Beispiel'));
		await expect(own.getByRole('button', { name: 'Rollen ändern' })).toBeVisible();
		await expect(own.queryByRole('button', { name: 'Zugang zurücksetzen' })).toBeNull();
		await expect(own.queryByRole('button', { name: 'Deaktivieren' })).toBeNull();
		await expect(own.queryByRole('button', { name: 'Wieder aktivieren' })).toBeNull();
	},
});

export const RowActionsByState = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvasElement }) {
		const other = within(rowOf(canvasElement, 'Max Muster'));
		await expect(other.getByRole('button', { name: 'Rollen ändern' })).toBeVisible();
		await expect(other.getByRole('button', { name: 'Zugang zurücksetzen' })).toBeVisible();
		await expect(other.getByRole('button', { name: 'Deaktivieren' })).toBeVisible();
		await expect(other.queryByRole('button', { name: 'Wieder aktivieren' })).toBeNull();

		// A deactivated person can be reactivated, but not reset or deactivated again.
		const deactivated = within(rowOf(canvasElement, 'Paula Probe'));
		await expect(deactivated.getByRole('button', { name: 'Rollen ändern' })).toBeVisible();
		await expect(deactivated.getByRole('button', { name: 'Wieder aktivieren' })).toBeVisible();
		await expect(deactivated.queryByRole('button', { name: 'Zugang zurücksetzen' })).toBeNull();
		await expect(deactivated.queryByRole('button', { name: 'Deaktivieren' })).toBeNull();
	},
});

export const LastAdminError = meta.story({
	decorators: [applicationConfig(setup({ setRoles: { error: 'last_admin', ok: false } }))],
	async play({ canvas, canvasElement }) {
		await userEvent.click(
			within(rowOf(canvasElement, 'Erika Beispiel')).getByRole('button', { name: 'Rollen ändern' }),
		);
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.click(dialog.getByRole('checkbox', { name: 'Admin' }));
		await userEvent.click(dialog.getByRole('button', { name: 'Speichern' }));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			'Es muss mindestens einen Admin geben.',
		);
		await expect(holder.fake?.received['setRoles']).toEqual([
			{ id: BOARD_ME.id, roles: ['board'] },
		]);
	},
});

export const ChangeRoles = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		await userEvent.click(
			within(rowOf(canvasElement, 'Max Muster')).getByRole('button', { name: 'Rollen ändern' }),
		);
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.click(dialog.getByRole('checkbox', { name: 'Beirat' }));
		await userEvent.click(dialog.getByRole('button', { name: 'Speichern' }));
		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		await expect(holder.fake?.received['setRoles']).toEqual([
			{ id: MAX_ID, roles: ['board', 'property_management'] },
		]);
		await waitFor(async () =>
			expect(document.activeElement).toBe(
				within(rowOf(canvasElement, 'Max Muster')).getByRole('button', { name: 'Rollen ändern' }),
			),
		);
	},
});

export const InviteShowsLink = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: 'Person einladen' }));
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.type(dialog.getByLabelText('Name'), 'Paula Probe');
		await userEvent.type(dialog.getByLabelText('E-Mail-Adresse'), 'Paula.Probe@Example.org');
		await userEvent.click(dialog.getByRole('checkbox', { name: 'Hausverwaltung' }));
		await userEvent.click(dialog.getByRole('button', { name: 'Einladen' }));
		await expect(
			await canvas.findByRole('heading', { name: 'Link für Paula Probe' }),
		).toBeVisible();
		await expect(holder.fake?.received['invite']).toEqual([
			{ email: 'paula.probe@example.org', name: 'Paula Probe', roles: ['property_management'] },
		]);
	},
});

export const EmailTaken = meta.story({
	decorators: [applicationConfig(setup({ invite: { error: 'email_taken', ok: false } }))],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: 'Person einladen' }));
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.type(dialog.getByLabelText('Name'), 'Max Muster');
		await userEvent.type(dialog.getByLabelText('E-Mail-Adresse'), 'max@example.org');
		await userEvent.click(dialog.getByRole('checkbox', { name: 'Hausverwaltung' }));
		await userEvent.click(dialog.getByRole('button', { name: 'Einladen' }));
		await expect(await dialog.findByRole('alert')).toHaveTextContent(
			'Für diese E-Mail-Adresse gibt es schon einen Zugang.',
		);
		// The dialog stays open, so the person can correct the address.
		await expect(dialog.getByLabelText('E-Mail-Adresse')).toBeVisible();
	},
});

export const ResetShowsLink = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		await userEvent.click(
			within(rowOf(canvasElement, 'Max Muster')).getByRole('button', {
				name: 'Zugang zurücksetzen',
			}),
		);
		const dialog = within(await canvas.findByRole('dialog'));
		await expect(
			dialog.getByText(
				'Alle Anmeldewege von Max Muster werden entfernt, und alle Geräte werden abgemeldet. Max Muster bekommt einen neuen Link, der 7 Tage gilt.',
			),
		).toBeVisible();
		await userEvent.click(dialog.getByRole('button', { name: 'Zurücksetzen' }));
		await expect(await canvas.findByRole('heading', { name: 'Link für Max Muster' })).toBeVisible();
		await expect(holder.fake?.received['reset']).toEqual([MAX_ID]);
	},
});

export const CancelReset = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		await userEvent.click(
			within(rowOf(canvasElement, 'Max Muster')).getByRole('button', {
				name: 'Zugang zurücksetzen',
			}),
		);
		await userEvent.click(
			within(await canvas.findByRole('dialog')).getByRole('button', { name: 'Abbrechen' }),
		);
		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		await expect(holder.fake?.received['reset']).toBeUndefined();
	},
});

export const Deactivate = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		await userEvent.click(
			within(rowOf(canvasElement, 'Max Muster')).getByRole('button', { name: 'Deaktivieren' }),
		);
		const dialog = within(await canvas.findByRole('dialog'));
		await expect(
			dialog.getByText(
				'Max Muster kann sich danach nicht mehr anmelden. Offene Links werden ungültig.',
			),
		).toBeVisible();
		await userEvent.click(dialog.getByRole('button', { name: 'Deaktivieren' }));
		await waitFor(async () => expect(holder.fake?.received['deactivate']).toEqual([MAX_ID]));
		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		await waitFor(async () =>
			expect(document.activeElement).toBe(
				within(rowOf(canvasElement, 'Max Muster')).getByRole('button', { name: 'Rollen ändern' }),
			),
		);
	},
});

export const Reactivate = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		await userEvent.click(
			within(rowOf(canvasElement, 'Paula Probe')).getByRole('button', {
				name: 'Wieder aktivieren',
			}),
		);
		await expect(
			await canvas.findByRole('heading', { name: 'Link für Paula Probe' }),
		).toBeVisible();
		await expect(holder.fake?.received['reactivate']).toEqual([PAULA_ID]);
	},
});

export const StaleAction = meta.story({
	decorators: [applicationConfig(setup({ reset: { error: 'person_deactivated', ok: false } }))],
	async play({ canvas, canvasElement }) {
		await userEvent.click(
			within(rowOf(canvasElement, 'Max Muster')).getByRole('button', {
				name: 'Zugang zurücksetzen',
			}),
		);
		await userEvent.click(
			within(await canvas.findByRole('dialog')).getByRole('button', { name: 'Zurücksetzen' }),
		);
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			'Das hat nicht geklappt. Bitte noch einmal versuchen.',
		);
		// The list shows the real state again.
		await expect(holder.fake?.reloads).toBeGreaterThan(0);
	},
});
