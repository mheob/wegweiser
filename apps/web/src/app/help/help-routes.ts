import type { Routes } from '@angular/router';

import { GlossaryPage } from '#/help/glossary-page';
import { GuidePage } from '#/help/guide-page';
import { guideGuard } from '#/help/help-guards';
import { HelpOverviewPage } from '#/help/help-overview-page';

/**
 * The pages of the help area. `app.routes.ts` mounts them twice under `hilfe`: inside the shell for
 * people in the app, and in the plain layout for everyone else.
 */
export const HELP_CHILDREN: Routes = [
	{ component: HelpOverviewPage, path: '', title: 'help.title.overview' },
	{ component: GlossaryPage, path: 'begriffe', title: 'help.title.glossary' },
	{
		canActivate: [guideGuard],
		component: GuidePage,
		path: ':guide',
		title: 'help.title.guide',
	},
];
