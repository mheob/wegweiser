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
import { HELP_CHILDREN } from '#/help/help-routes';
import { Shell } from '#/shell/shell';

/**
 * The sign-in pages and the shell are part of the first load; every other page loads when it is
 * opened, which keeps that load small.
 */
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
	{
		children: HELP_CHILDREN,
		loadComponent: async () => {
			const { HelpLayout } = await import('#/help/help-layout');
			return HelpLayout;
		},
		path: 'hilfe',
	},
	{
		// The shell frames every page after the sign-in; no route outside it may load the WEG identity.
		canMatch: [signedInGuard, setupDoneGuard],
		children: [
			{
				loadComponent: async () => {
					const { OverviewPage } = await import('#/pages/overview-page');
					return OverviewPage;
				},
				path: '',
				title: 'pages.title.overview',
			},
			{
				loadComponent: async () => {
					const { MyTasksPage } = await import('#/tasks/my-tasks-page');
					return MyTasksPage;
				},
				path: 'meine-aufgaben',
				title: 'pages.title.myTasks',
			},
			{
				loadComponent: async () => {
					const { ProjectsPage } = await import('#/projects/projects-page');
					return ProjectsPage;
				},
				path: 'projekte',
				title: 'pages.title.projects',
			},
			{
				loadComponent: async () => {
					const { ProjectSettingsPage } = await import('#/projects/project-settings-page');
					return ProjectSettingsPage;
				},
				path: 'projekte/:id/einstellungen',
				title: 'pages.title.projectSettings',
			},
			{
				canActivate: [permissionGuard('providers.manage')],
				loadComponent: async () => {
					const { ProvidersPage } = await import('#/providers/providers-page');
					return ProvidersPage;
				},
				path: 'dienstleister',
				title: 'pages.title.providers',
			},
			{
				canActivate: [permissionGuard('providers.manage')],
				loadComponent: async () => {
					const { ProviderPage } = await import('#/providers/provider-page');
					return ProviderPage;
				},
				path: 'dienstleister/:id',
				title: 'pages.title.provider',
			},
			{
				canActivate: [permissionGuard('maintenance.manage')],
				loadComponent: async () => {
					const { MaintenancePage } = await import('#/maintenance/maintenance-page');
					return MaintenancePage;
				},
				path: 'wartung',
				title: 'pages.title.maintenance',
			},
			{
				canActivate: [permissionGuard('maintenance.manage')],
				loadComponent: async () => {
					const { MaintenanceEntryPage } = await import('#/maintenance/maintenance-entry-page');
					return MaintenanceEntryPage;
				},
				path: 'wartung/:id',
				title: 'pages.title.maintenanceEntry',
			},
			{
				// One component for both, so the list stays as it is while a task opens and closes.
				children: [
					{ children: [], path: 'projekte/:id', title: 'pages.title.project' },
					{ children: [], path: 'aufgaben/:id', title: 'pages.title.task' },
				],
				loadComponent: async () => {
					const { TaskRoute } = await import('#/tasks/task-route');
					return TaskRoute;
				},
				path: '',
			},
			{
				loadComponent: async () => {
					const { SettingsPage } = await import('#/settings/settings-page');
					return SettingsPage;
				},
				path: 'einstellungen',
				title: 'pages.title.settings',
			},
			{
				loadComponent: async () => {
					const { SecurityPage } = await import('#/settings/security-page');
					return SecurityPage;
				},
				path: 'einstellungen/sicherheit',
				title: 'pages.title.security',
			},
			{
				canActivate: [permissionGuard('users.manage')],
				loadComponent: async () => {
					const { PeoplePage } = await import('#/people/people-page');
					return PeoplePage;
				},
				path: 'personen',
				title: 'pages.title.people',
			},
			{
				canActivate: [permissionGuard('users.manage')],
				loadComponent: async () => {
					const { PeopleHistoryPage } = await import('#/people/people-history-page');
					return PeopleHistoryPage;
				},
				path: 'personen/verlauf',
				title: 'pages.title.peopleHistory',
			},
		],
		component: Shell,
		path: '',
	},
	{
		loadComponent: async () => {
			const { NotFoundPage } = await import('#/pages/not-found-page');
			return NotFoundPage;
		},
		path: '**',
		title: 'pages.title.notFound',
	},
];
