import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { glossaryTermKey, glossaryTextKey, registerHelpTexts } from '@wegweiser/shared';

import { ContactBlock } from '#/help/contact-block';
import { HelpAccess } from '#/help/help-access';
import { TPipe } from '#/i18n/t-pipe';

/** The glossary: the terms the person may read. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [ContactBlock, RouterLink, TPipe],
	selector: 'app-glossary-page',
	styleUrl: './help.css',
	templateUrl: './glossary-page.html',
})
export class GlossaryPage {
	protected readonly access = inject(HelpAccess);
	protected readonly glossaryTermKey = glossaryTermKey;
	protected readonly glossaryTextKey = glossaryTextKey;

	public constructor() {
		registerHelpTexts();
	}
}
