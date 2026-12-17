import { ChangeDetectionStrategy, Component } from '@angular/core';

import { TPipe } from '#/i18n/t-pipe';

/** The start page. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [TPipe],
	selector: 'app-overview-page',
	templateUrl: './overview-page.html',
})
export class OverviewPage {}
