import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { TPipe } from '#/i18n/t-pipe';

/** Shown for every address no route matches. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [RouterLink, TPipe],
	selector: 'app-not-found-page',
	templateUrl: './not-found-page.html',
})
export class NotFoundPage {}
