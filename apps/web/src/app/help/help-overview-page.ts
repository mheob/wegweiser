import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { guideTitleKey, registerHelpTexts, topicKey } from '@wegweiser/shared';

import { ContactBlock } from '#/help/contact-block';
import { HelpAccess } from '#/help/help-access';
import { TPipe } from '#/i18n/t-pipe';
import { Tour } from '#/tour/tour';

/** The help overview: the guides the person may open, by topic, the glossary and the contact. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [ContactBlock, RouterLink, TPipe],
	selector: 'app-help-overview-page',
	styleUrl: './help.css',
	templateUrl: './help-overview-page.html',
})
export class HelpOverviewPage {
	protected readonly access = inject(HelpAccess);
	protected readonly tour = inject(Tour);
	protected readonly guideTitleKey = guideTitleKey;
	protected readonly topicKey = topicKey;

	public constructor() {
		registerHelpTexts();
	}
}
