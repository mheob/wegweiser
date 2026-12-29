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
import { helpInShellMatch } from '#/help/help-guards';
import { HelpLayout } from '#/help/help-layout';
import { HELP_CHILDREN } from '#/help/help-routes';
import { NotFoundPage } from '#/pages/not-found-page';
import { OverviewPage } from '#/pages/overview-page';
import { PeopleHistoryPage } from '#/people/people-history-page';
import { PeoplePage } from '#/people/people-page';
import { ProjectSettingsPage } from '#/projects/project-settings-page';
import { ProjectsPage } from '#/projects/projects-page';
import { SecurityPage } from '#/settings/security-page';
import { SettingsPage } from '#/settings/settings-page';
import { Shell } from '#/shell/shell';
import { TaskRoute } from '#/tasks/task-route';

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
		// Help inside the app frame for people with a complete setup; the same paths below open the
		// plain layout for everyone else, which shows the public sign-in help only.
		canMatch: [helpInShellMatch],
		children: HELP_CHILDREN,
		component: Shell,
		path: 'hilfe',
	},
	{ children: HELP_CHILDREN, component: HelpLayout, path: 'hilfe' },
	{
		// The shell frames every page after the sign-in; no route outside it may load the WEG identity.
		canMatch: [signedInGuard, setupDoneGuard],
		children: [
			{ component: OverviewPage, path: '', title: 'pages.title.overview' },
			{ component: ProjectsPage, path: 'projekte', title: 'pages.title.projects' },
			{
				component: ProjectSettingsPage,
				path: 'projekte/:id/einstellungen',
				title: 'pages.title.projectSettings',
			},
			{
				// One component for both, so the list stays as it is while a task opens and closes.
				children: [
					{ children: [], path: 'projekte/:id', title: 'pages.title.project' },
					{ children: [], path: 'aufgaben/:id', title: 'pages.title.task' },
				],
				component: TaskRoute,
				path: '',
			},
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
			{
				canActivate: [permissionGuard('users.manage')],
				component: PeopleHistoryPage,
				path: 'personen/verlauf',
				title: 'pages.title.peopleHistory',
			},
		],
		component: Shell,
		path: '',
	},
	{ component: NotFoundPage, path: '**', title: 'pages.title.notFound' },
];
