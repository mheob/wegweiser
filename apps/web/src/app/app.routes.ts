import type { Routes } from '@angular/router';

import {
	permissionGuard,
	setupDoneGuard,
	setupPendingGuard,
	signedInGuard,
	signedOutGuard,
} from '#/auth/guards';
import { InvitationPage } from '#/auth/invitation-page';
import { SetupPage } from '#/auth/setup-page';
import { SignInPage } from '#/auth/sign-in-page';
import { NotFoundPage } from '#/pages/not-found-page';
import { OverviewPage } from '#/pages/overview-page';
import { PeoplePage } from '#/people/people-page';
import { SecurityPage } from '#/settings/security-page';
import { SettingsPage } from '#/settings/settings-page';
import { Shell } from '#/shell/shell';

export const routes: Routes = [
	{
		canActivate: [signedOutGuard],
		component: SignInPage,
		path: 'anmelden',
		title: 'pages.title.signIn',
	},
	{
		component: InvitationPage,
		path: 'einladung',
		title: 'pages.title.invitation',
	},
	{
		canActivate: [signedInGuard, setupPendingGuard],
		component: SetupPage,
		path: 'einrichten',
		title: 'pages.title.setup',
	},
	{
		// The shell frames every page after the sign-in; no route outside it may load the WEG identity.
		canMatch: [signedInGuard, setupDoneGuard],
		children: [
			{ component: OverviewPage, path: '', title: 'pages.title.overview' },
			{ component: SettingsPage, path: 'einstellungen', title: 'pages.title.settings' },
			{
				component: SecurityPage,
				path: 'einstellungen/sicherheit',
				title: 'pages.title.security',
			},
			{
				canActivate: [permissionGuard('users.manage')],
				component: PeoplePage,
				path: 'personen',
				title: 'pages.title.people',
			},
		],
		component: Shell,
		path: '',
	},
	{ component: NotFoundPage, path: '**', title: 'pages.title.notFound' },
];
