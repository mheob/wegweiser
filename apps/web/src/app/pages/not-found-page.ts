import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Shown for every address no route matches. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [RouterLink],
	selector: 'app-not-found-page',
	templateUrl: './not-found-page.html',
})
export class NotFoundPage {}
