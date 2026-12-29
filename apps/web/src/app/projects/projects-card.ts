import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { lastLoaded } from '#/api/last-loaded';
import { SessionStore } from '#/auth/session-store';
import { TPipe } from '#/i18n/t-pipe';
import { LoadProblemComponent } from '#/projects/load-problem';
import { ProjectsApi } from '#/projects/projects-api';
import { IconComponent } from '#/ui/icon';

/** The start page card with the projects of the person that are not archived. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'wg-card wg-card--outlined' },
	imports: [IconComponent, LoadProblemComponent, RouterLink, TPipe],
	selector: 'app-projects-card',
	styleUrl: './projects-card.css',
	templateUrl: './projects-card.html',
})
export class ProjectsCardComponent {
	private readonly api = inject(ProjectsApi);
	private readonly session = inject(SessionStore);

	protected readonly loaded = lastLoaded(this.api.projects, () => this.session.me()?.id ?? '');
	protected readonly failed = computed(() => this.api.projects.error() !== undefined);
	protected readonly projects = computed(() =>
		(this.loaded()?.projects ?? []).filter(({ archived }) => !archived),
	);

	public constructor() {
		// The list may be from an earlier visit: counts and rights change in the meantime.
		this.api.projects.reload();
	}
}
