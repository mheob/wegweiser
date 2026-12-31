import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
	findGuide,
	glossaryTermKey,
	guideLeadKey,
	guideTitleKey,
	registerHelpTexts,
	stepAltKey,
	stepTextKey,
} from '@wegweiser/shared';
import { map } from 'rxjs';

import { ContactBlock } from '#/help/contact-block';
import { HelpAccess } from '#/help/help-access';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';

/** One guide: lead, numbered steps, related guides, terms and the contact. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [ContactBlock, RouterLink, TPipe],
	selector: 'app-guide-page',
	styleUrl: './help.css',
	templateUrl: './guide-page.html',
})
export class GuidePage {
	private readonly access = inject(HelpAccess);
	private readonly i18n = inject(I18n);
	private readonly id = toSignal(
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Angular's ParamMap
		inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('guide'))),
		{ initialValue: null },
	);

	/** The guide; `guideGuard` has already sent every other address away. */
	protected readonly guide = computed(() => {
		const id = this.id();
		return id === null ? undefined : findGuide(id);
	});
	/** Related guides the person may open. */
	protected readonly related = computed(() =>
		(this.guide()?.related ?? []).flatMap((id) => {
			const guide = findGuide(id);
			return guide !== undefined && this.access.canSee(guide) ? [guide] : [];
		}),
	);
	/** Terms the person may read; public guides only list public ones by the registry test. */
	protected readonly terms = computed(() => this.guide()?.glossary ?? []);

	/** The size of every screenshot: the desktop viewport of the generator (`e2e/screenshots/`). */
	protected readonly shotSize = { height: 800, width: 1280 } as const;

	protected readonly glossaryTermKey = glossaryTermKey;
	protected readonly guideLeadKey = guideLeadKey;
	protected readonly guideTitleKey = guideTitleKey;
	protected readonly stepAltKey = stepAltKey;
	protected readonly stepTextKey = stepTextKey;

	public constructor() {
		registerHelpTexts();
	}

	/**
	 * @param file - The file name of a step's screenshot.
	 * @returns Its address: the images are static files, one folder per language.
	 */
	protected shotPath(file: string): string {
		return `/help/${this.i18n.locale()}/${file}`;
	}
}
