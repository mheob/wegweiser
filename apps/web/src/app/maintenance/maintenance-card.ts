/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { registerMaintenanceTexts, type Translator } from '@wegweiser/shared';

import { lastLoaded } from '#/api/last-loaded';
import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { MaintenanceApi } from '#/maintenance/maintenance-api';
import { groupMaintenance } from '#/maintenance/maintenance-groups';
import { MaintenanceStatusChipComponent } from '#/maintenance/maintenance-status-chip';
import { shownToDo } from '#/maintenance/to-do-text';
import { LoadProblemComponent } from '#/projects/load-problem';
import { todayInBerlin } from '#/tasks/due-date';
import { IconComponent } from '#/ui/icon';

/** How many lines the card shows. */
const SHOWN = 5;

/**
 * The start page card with what needs someone in the maintenance, in the order of its page. Only for
 * who may manage it; load it deferred, so its texts and code stay out of the initial bundle.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'wg-card wg-card--outlined' },
	imports: [IconComponent, LoadProblemComponent, MaintenanceStatusChipComponent, RouterLink, TPipe],
	selector: 'app-maintenance-card',
	styleUrl: './maintenance-card.css',
	templateUrl: './maintenance-card.html',
})
export class MaintenanceCardComponent {
	private readonly api = inject(MaintenanceApi);
	private readonly i18n = inject(I18n);
	private readonly session = inject(SessionStore);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);

	protected readonly loaded = lastLoaded(
		this.api.entries,
		() => this.session.me()?.id ?? '',
		() => {
			const refused: number = HttpStatusCode.Forbidden;
			const error = this.api.entries.error();
			return error instanceof HttpErrorResponse && error.status === refused;
		},
	);
	/** The first load of this card has ended: an error of before does not count until then. */
	private readonly settled = signal(false);
	protected readonly failed = computed(
		() => this.settled() && this.api.entries.error() !== undefined,
	);
	protected readonly lines = computed(() => {
		const today = todayInBerlin(new Date());
		const filter = { ended: false, kind: '', performer: '' } as const;
		return groupMaintenance(this.loaded()?.entries ?? [], filter, today)
			.toDo.slice(0, SHOWN)
			.map((line) => shownToDo(line, { locale: this.i18n.locale(), t: this.translator, today }));
	});
	protected readonly retry = (): void => {
		this.api.reload();
	};

	public constructor() {
		registerMaintenanceTexts();
		// The list may be from an earlier visit, and days pass.
		this.api.entries.reload();
		effect(() => {
			if (!this.api.entries.isLoading()) this.settled.set(true);
		});
	}
}
