import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { ProjectsCardComponent } from '#/projects/projects-card';
import { LostSavesComponent } from '#/tasks/lost-saves-list';
import { NextTasksCardComponent } from '#/tasks/next-tasks-card';
import { firstName } from '#/ui/person-name';

/** The start page: what is next for the person, in cards. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [LostSavesComponent, NextTasksCardComponent, ProjectsCardComponent, TPipe],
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
