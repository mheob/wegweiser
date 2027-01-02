/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types and the shared types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	type ElementRef,
	inject,
	input,
	output,
	signal,
	viewChild,
} from '@angular/core';
import {
	cleanFileName,
	type ConfirmWeeksRequest,
	type MaintenanceDetail,
	MAX_ATTACHMENT_BYTES,
	MAX_EXECUTION_NOTE,
	type MessageKey,
	type Translator,
} from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { fileProblemOf } from '#/files/attachment-uploads';
import { formatFileSize } from '#/files/file-size';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { checkWeeks, draftOfWeek, type WeekDraft } from '#/maintenance/confirm-weeks-draft';
import { EntryDialogComponent } from '#/maintenance/entry-dialog';
import { enterable } from '#/maintenance/week-choice';
import { weekPeriodText } from '#/maintenance/weeks-text';
import { todayInBerlin } from '#/tasks/due-date';
import { IconComponent } from '#/ui/icon';

interface ConfirmWeeksBody {
	/** What is uploaded once the weeks are confirmed. */
	readonly files: readonly File[];
	readonly weeks: ConfirmWeeksRequest['weeks'];
}

/** The weeks that are confirmed in one step, each with its defect, and the photo for all of them. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [EntryDialogComponent, IconComponent, ProblemAlertComponent, TPipe],
	selector: 'app-confirm-weeks-dialog',
	styleUrls: ['./entry-field.css', './confirm-weeks-dialog.css'],
	templateUrl: './confirm-weeks-dialog.html',
})
class ConfirmWeeksDialogComponent {
	public readonly busy = input(false);
	/** The entry as it is now: weeks that were entered meanwhile are left out. */
	public readonly entry = input.required<MaintenanceDetail>();
	public readonly problem = input<MessageKey | null>(null);
	/** The Mondays of the chosen weeks. */
	public readonly weeks = input.required<readonly string[]>();

	public readonly dismissed = output();
	public readonly submitted = output<ConfirmWeeksBody>();

	private readonly i18n = inject(I18n);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);
	private readonly frame = viewChild.required(EntryDialogComponent);
	private readonly add = viewChild<ElementRef<HTMLElement>>('add');

	private readonly today = todayInBerlin(new Date());
	private readonly drafts = signal<ReadonlyMap<string, WeekDraft>>(new Map());
	/** A save was refused: the problems show until the notes are right. */
	private readonly refused = signal(false);

	private readonly open = computed(() => enterable(this.weeks(), this.entry(), this.today));
	private readonly checked = computed(() => checkWeeks(this.open(), this.drafts()));
	protected readonly rows = computed(() => {
		const open = new Set(this.open());
		const refused = this.refused() ? this.checked().refused : new Set<string>();
		const drafts = this.drafts();
		return this.weeks().map((week) => ({
			draft: draftOfWeek(drafts, week),
			name: weekPeriodText(week, this.translator, this.i18n.locale()),
			refused: refused.has(week),
			taken: !open.has(week),
			week,
		}));
	});

	protected readonly maxNote = String(MAX_EXECUTION_NOTE);
	protected readonly maxSize = computed(() =>
		formatFileSize(MAX_ATTACHMENT_BYTES, this.i18n.locale()),
	);
	protected readonly files = signal<readonly File[]>([]);
	/** Why chosen files were not taken. */
	protected readonly fileProblem = signal<string | null>(null);
	protected readonly changed = computed(
		() =>
			this.files().length > 0 ||
			[...this.drafts().values()].some(({ defect, note }) => defect || note !== ''),
	);

	protected markDefect(week: string, target: EventTarget | null): void {
		if (target instanceof HTMLInputElement) this.patch(week, { defect: target.checked });
	}

	protected editNote(week: string, target: EventTarget | null): void {
		if (target instanceof HTMLTextAreaElement) this.patch(week, { note: target.value });
	}

	protected chooseFiles(control: HTMLInputElement): void {
		const chosen = [...(control.files ?? [])];
		// The same file can be chosen again: without this, that is no change.
		control.value = '';
		const problems: string[] = [];
		const taken = chosen.filter((file) => {
			const reason = this.reasonAgainst(file);
			if (reason !== null) {
				problems.push(this.i18n.translate('tasks.list.refused', { name: file.name, reason }));
			}
			return reason === null;
		});
		this.fileProblem.set(problems.length === 0 ? null : problems.join(' '));
		this.files.update((files) => [...files, ...taken]);
	}

	protected removeFile(file: File): void {
		if (this.busy()) return;
		this.files.update((files) => files.filter((other) => other !== file));
		this.add()?.nativeElement.focus();
	}

	protected submit(): void {
		const { refused, weeks } = this.checked();
		this.refused.set(refused.size > 0);
		if (refused.size > 0) this.frame().focusInvalid();
		// Without a week left, the problem above says so.
		else if (weeks !== null) this.submitted.emit({ files: this.files(), weeks });
	}

	private patch(week: string, changes: Partial<WeekDraft>): void {
		this.drafts.update((drafts) =>
			new Map(drafts).set(week, { ...draftOfWeek(drafts, week), ...changes }),
		);
	}

	private reasonAgainst(file: File): string | null {
		const problem = fileProblemOf(file, cleanFileName(file.name));
		return problem === null
			? null
			: this.i18n.translate(`tasks.attachments.${problem}`, { max: this.maxSize() });
	}
}

export type { ConfirmWeeksBody };
export { ConfirmWeeksDialogComponent };
