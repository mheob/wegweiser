/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types and the shared types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
	output,
	signal,
	viewChild,
} from '@angular/core';
import {
	dropReasonSchema,
	type DropWeeksRequest,
	type MaintenanceDetail,
	MAX_DROP_REASON,
	type MessageKey,
} from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { EntryDialogComponent } from '#/maintenance/entry-dialog';
import { enterable } from '#/maintenance/week-choice';
import { weekPeriodText } from '#/maintenance/weeks-text';
import { todayInBerlin } from '#/tasks/due-date';
import { IconComponent } from '#/ui/icon';

type DropWeeksBody = Pick<DropWeeksRequest, 'reason' | 'weeks'>;

/** Weeks in which the check is dropped, with one reason for all of them. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [EntryDialogComponent, IconComponent, TPipe],
	selector: 'app-drop-weeks-dialog',
	styleUrls: ['./entry-field.css'],
	templateUrl: './drop-weeks-dialog.html',
})
class DropWeeksDialogComponent {
	public readonly busy = input(false);
	/** The entry as it is now: weeks that were entered meanwhile are left out. */
	public readonly entry = input.required<MaintenanceDetail>();
	public readonly problem = input<MessageKey | null>(null);
	/** The Mondays of the chosen weeks. */
	public readonly weeks = input.required<readonly string[]>();

	public readonly dismissed = output();
	public readonly submitted = output<DropWeeksBody>();

	private readonly i18n = inject(I18n);
	private readonly frame = viewChild.required(EntryDialogComponent);

	private readonly today = todayInBerlin(new Date());
	protected readonly maxReason = String(MAX_DROP_REASON);
	protected readonly reason = signal('');
	private readonly attempted = signal(false);
	/** A save was refused: the problem shows until the reason is right. */
	protected readonly refused = computed(
		() => this.attempted() && !dropReasonSchema.safeParse(this.reason()).success,
	);

	private readonly open = computed(() => enterable(this.weeks(), this.entry(), this.today));
	protected readonly rows = computed(() => {
		const open = new Set(this.open());
		return this.weeks().map((week) => ({
			name: weekPeriodText(
				week,
				(key, params) => this.i18n.translate(key, params),
				this.i18n.locale(),
			),
			taken: !open.has(week),
			week,
		}));
	});

	protected edit(target: EventTarget | null): void {
		if (target instanceof HTMLTextAreaElement) this.reason.set(target.value);
	}

	protected submit(): void {
		const parsed = dropReasonSchema.safeParse(this.reason());
		this.attempted.set(true);
		if (!parsed.success) this.frame().focusInvalid();
		// Without a week left, the problem above says so.
		else if (this.open().length > 0) {
			this.submitted.emit({ reason: parsed.data, weeks: this.open() });
		}
	}
}

export type { DropWeeksBody };
export { DropWeeksDialogComponent };
