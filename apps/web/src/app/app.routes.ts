import type { Routes } from '@angular/router';

import {
	permissionGuard,
	setupDoneGuard,
	setupPendingGuard,
	signedInGuard,
	signedOutGuard,
} from '#/auth/guards';
import { InvitationPage } from '#/auth/invitation-page';
import { SignInPage } from '#/auth/sign-in-page';
import { NotFoundPage } from '#/pages/not-found-page';
import { OverviewPage } from '#/pages/overview-page';
import { PlaceholderPage } from '#/pages/placeholder-page';
import { SettingsPage } from '#/settings/settings-page';
import { Shell } from '#/shell/shell';

// The pages of setup, security settings and people are placeholders until the
// tasks 9 and 10 of stage 1b replace them.
export const routes: Routes = [
	{
		canActivate: [signedOutGuard],
		component: SignInPage,
		path: 'anmelden',
		title: 'Anmelden – WEGweiser',
	},
	{
		component: InvitationPage,
		path: 'einladung',
		title: 'Einladung – WEGweiser',
	},
	{
		canActivate: [signedInGuard, setupPendingGuard],
		component: PlaceholderPage,
		data: { heading: 'Einrichten' },
		path: 'einrichten',
		title: 'Einrichten – WEGweiser',
	},
	{
		// The shell frames every page after the sign-in; no route outside it may load the WEG identity.
		canMatch: [signedInGuard, setupDoneGuard],
		children: [
			{ component: OverviewPage, path: '', title: 'Übersicht – WEGweiser' },
			{ component: SettingsPage, path: 'einstellungen', title: 'Einstellungen – WEGweiser' },
			{
				component: PlaceholderPage,
				data: { heading: 'Sicherheit' },
				path: 'einstellungen/sicherheit',
				title: 'Sicherheit – WEGweiser',
			},
			{
				canActivate: [permissionGuard('users.manage')],
				component: PlaceholderPage,
				data: { heading: 'Personen' },
				path: 'personen',
				title: 'Personen – WEGweiser',
			},
		],
		component: Shell,
		path: '',
	},
	{ component: NotFoundPage, path: '**', title: 'Seite nicht gefunden – WEGweiser' },
];
