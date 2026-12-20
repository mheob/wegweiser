import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

import { LanguageSwitch } from '#/i18n/language-switch';
import { TPipe } from '#/i18n/t-pipe';
import { WegLogoComponent } from '#/ui/weg-logo';
import { WordmarkComponent } from '#/ui/wordmark';

/**
 * The frame of the help pages before the sign-in: a plain page like the sign-in page, with the way
 * back to where the person came from (the sign-in, invitation or setup page) or to the sign-in.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [LanguageSwitch, RouterLink, RouterOutlet, TPipe, WegLogoComponent, WordmarkComponent],
	selector: 'app-help-layout',
	styleUrl: './help-layout.css',
	templateUrl: './help-layout.html',
})
export class HelpLayout {
	private readonly location = inject(Location);

	/** Whether the app itself opened this page, so the browser's history has the page before it. */
	protected readonly canGoBack = (() => {
		const state: unknown = this.location.getState();
		const id =
			typeof state === 'object' && state !== null && 'navigationId' in state
				? state.navigationId
				: 1;
		return typeof id === 'number' && id > 1;
	})();

	protected goBack(): void {
		this.location.back();
	}
}
