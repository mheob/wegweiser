import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

/** A stand-in for a page of a later task of stage 1b: the route's `data.heading` as title. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	selector: 'app-placeholder-page',
	templateUrl: './placeholder-page.html',
})
export class PlaceholderPage {
	protected readonly heading = String(inject(ActivatedRoute).snapshot.data['heading'] ?? '');
}
