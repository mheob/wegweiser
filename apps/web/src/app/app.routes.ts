import type { Routes } from '@angular/router';

import { NotFoundPage } from './pages/not-found-page';
import { OverviewPage } from './pages/overview-page';
import { SettingsPage } from './settings/settings-page';

export const routes: Routes = [
	{ component: OverviewPage, path: '', title: 'Übersicht – WEGweiser' },
	{ component: SettingsPage, path: 'einstellungen', title: 'Einstellungen – WEGweiser' },
	{ component: NotFoundPage, path: '**', title: 'Seite nicht gefunden – WEGweiser' },
];
