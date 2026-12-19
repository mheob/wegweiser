import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { firstName } from '#/ui/person-name';

/** The start page. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [TPipe],
	selector: 'app-overview-page',
	templateUrl: './overview-page.html',
})
export class OverviewPage {
	private readonly i18n = inject(I18n);

	private readonly session = inject(SessionStore);

	/** The first word of the signed-in person's name; `''` without a person or a name. */
	protected readonly firstName = computed(() => firstName(this.session.me()?.name ?? ''));

	/** The lead, one sentence: it greets the person when they have a first name. */
	protected readonly lead = computed(() => {
		const name = this.firstName();
		return name === ''
			? this.i18n.translate('pages.overview.text')
			: this.i18n.translate('pages.overview.greeting', { firstName: name });
	});
}
