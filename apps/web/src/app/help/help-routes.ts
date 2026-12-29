import type { Routes } from '@angular/router';

import { guideGuard } from '#/help/help-guards';

/**
 * The pages of the help area. `app.routes.ts` mounts them twice under `hilfe`: inside the shell for
 * people in the app, and in the plain layout for everyone else.
 */
export const HELP_CHILDREN: Routes = [
	{
		loadComponent: async () => {
			const { HelpOverviewPage } = await import('#/help/help-overview-page');
			return HelpOverviewPage;
		},
		path: '',
		title: 'help.title.overview',
	},
	{
		loadComponent: async () => {
			const { GlossaryPage } = await import('#/help/glossary-page');
			return GlossaryPage;
		},
		path: 'begriffe',
		title: 'help.title.glossary',
	},
	{
		canActivate: [guideGuard],
		loadComponent: async () => {
			const { GuidePage } = await import('#/help/guide-page');
			return GuidePage;
		},
		path: ':guide',
		title: 'help.title.guide',
	},
];
