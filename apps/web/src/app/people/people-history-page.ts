/* oxlint-disable typescript/prefer-readonly-parameter-types -- the schema types are mutable */
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	ElementRef,
	inject,
	Injector,
	type OnInit,
	signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Translator } from '@wegweiser/shared';
import { formatBerlinDateTime } from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { InfoHint } from '#/help/info-hint';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { AuditApi } from '#/people/audit-api';
import {
	auditActionText,
	auditActorText,
	auditReasonText,
	auditSubjectText,
} from '#/people/audit-texts';

/** The history of the rights, for admins: who changed whose access, when and why. Read only. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [InfoHint, ProblemAlertComponent, RouterLink, TPipe],
	selector: 'app-people-history-page',
	styleUrl: './people-history-page.css',
	templateUrl: './people-history-page.html',
})
export class PeopleHistoryPage implements OnInit {
	private readonly api = inject(AuditApi);
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);

	protected readonly busy = signal(false);
	protected readonly failed = signal(false);
	protected readonly hasMore = this.api.hasMore;
	/** Whether the first page is there. The service may still hold the entries of an earlier visit. */
	protected readonly loaded = signal(false);
	protected readonly rows = computed(() => {
		const locale = this.i18n.locale();
		const t: Translator = (key, params) => this.i18n.translate(key, params);
		return this.api.entries().map((entry) => ({
			action: auditActionText(entry, t),
			actor: auditActorText(entry, t),
			id: entry.id,
			reason: auditReasonText(entry.reason, t),
			subject: auditSubjectText(entry, t),
			time: formatBerlinDateTime(new Date(entry.occurredAt), locale),
		}));
	});

	public ngOnInit(): void {
		// oxlint-disable-next-line eslint/no-void -- the page renders while the entries load
		void this.loadFirst();
	}

	/** Loads older entries and puts the focus on the first of them, because the button may be gone. */
	protected async loadMore(): Promise<void> {
		if (this.busy()) return;
		const known = this.rows().length;
		this.busy.set(true);
		this.failed.set(false);
		const result = await this.api.loadMore();
		this.busy.set(false);
		this.failed.set(!result.ok);
		const [first] = this.rows().slice(known);
		if (result.ok && this.rows().length > known) this.focusEntry(first.id);
	}

	private async loadFirst(): Promise<void> {
		const result = await this.api.load();
		this.failed.set(!result.ok);
		this.loaded.set(result.ok);
	}

	private focusEntry(id: string): void {
		afterNextRender(
			() => this.host.nativeElement.querySelector<HTMLElement>(`#entry-${id}`)?.focus(),
			{ injector: this.injector },
		);
	}
}
