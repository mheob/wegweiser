import { ChangeDetectionStrategy, Component } from '@angular/core';

/** The start page. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	selector: 'app-overview-page',
	templateUrl: './overview-page.html',
})
export class OverviewPage {}
