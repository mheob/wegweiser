/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types and the shared types are mutable */
/* oxlint-disable import/max-dependencies -- the page puts the parts of an entry and their forms together */
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	ElementRef,
	inject,
	Injector,
	linkedSignal,
	untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
	type ApiErrorCode,
	type MaintenanceDate,
	type MaintenanceDetail,
	type MessageKey,
	type Outage,
	outageStart,
	registerMaintenanceTexts,
	type Translator,
} from '@wegweiser/shared';
import { map } from 'rxjs';

import type { ApiResult } from '#/api/api-result';
import { isMissing } from '#/api/last-loaded';
import { ProblemAlertComponent } from '#/auth/problem-alert';
import { SessionStore } from '#/auth/session-store';
import { AttachmentUploads } from '#/files/attachment-uploads';
import type { FileOwner } from '#/files/file-owner';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { CloseDialogComponent } from '#/maintenance/close-dialog';
import type { CloseBody, CloseMode } from '#/maintenance/close-draft';
import {
	ConfirmWeeksDialogComponent,
	type ConfirmWeeksBody,
} from '#/maintenance/confirm-weeks-dialog';
import { DateDialogComponent, type DateMode, type DatePlan } from '#/maintenance/date-dialog';
import { DropWeeksDialogComponent, type DropWeeksBody } from '#/maintenance/drop-weeks-dialog';
import {
	announceChange,
	closeChange,
	endChange,
	type EntryChange,
	outageChange,
	planChange,
	reopenChange,
	reportChange,
} from '#/maintenance/entry-changes';
import { EntryEditComponent } from '#/maintenance/entry-edit';
import { EntryHeadComponent, type HeadAction } from '#/maintenance/entry-head';
import { EntryRunner } from '#/maintenance/entry-runner';
import { MaintenanceApi, OUTDATED } from '#/maintenance/maintenance-api';
import { MaintenanceHistoryComponent } from '#/maintenance/maintenance-history';
import { MaintenanceLogComponent, type RecordRequest } from '#/maintenance/maintenance-log';
import { actionProblem, loadProblem, pageProblem } from '#/maintenance/maintenance-problem-text';
import { type OpenDateAction, OpenDateComponent } from '#/maintenance/open-date';
import { OutageFormComponent } from '#/maintenance/outage-form';
import { ShownOwners } from '#/maintenance/shown-owners';
import { WeeklySectionComponent, type WeeksRequest } from '#/maintenance/weekly-section';
import {
	confirmWeeksChange,
	dropWeeksChange,
	resetWeeksChange,
	weeksProblem,
} from '#/maintenance/weeks-changes';
import { weeksText } from '#/maintenance/weeks-text';
import { NotFoundPage } from '#/pages/not-found-page';
import { ConfirmDialogComponent } from '#/projects/confirm-dialog';
import { catchLostFocus } from '#/providers/lost-focus';
import { LostSavesComponent } from '#/tasks/lost-saves-list';
import { IconComponent } from '#/ui/icon';

/** What a form is for. */
type FormKind =
	| { readonly kind: 'close'; readonly mode: CloseMode }
	| { readonly kind: 'date'; readonly mode: DateMode }
	| { readonly kind: 'outage' }
	| { readonly kind: 'confirmWeeks'; readonly weeks: readonly string[] }
	| { readonly kind: 'dropWeeks'; readonly weeks: readonly string[] };

/** The form that is open, with what it was opened for. */
type Form = FormKind & {
	readonly date: MaintenanceDate | null;
	/** The entry as the form opened, for when it is gone by now. */
	readonly entry: MaintenanceDetail;
	/** The control that opened it. */
	readonly opener: string;
	/** What a change is based on; null after a refusal: then the state that is shown. */
	readonly revision: number | null;
};

type Question =
	| { readonly kind: 'delete' }
	| { readonly kind: 'end' }
	| { readonly kind: 'reopen'; readonly dateId: string }
	| { readonly kind: 'reset'; readonly weeks: readonly string[] };

/**
 * @param form - The open form.
 * @returns The state its date must have for a save to be accepted; null where it needs no date.
 */
function stateNeeded(form: Form): 'done' | 'open' | null {
	if (form.kind === 'outage') return 'open';
	if (form.kind === 'confirmWeeks' || form.kind === 'dropWeeks') return null;
	if (form.kind === 'date') return form.mode === 'resume' ? null : 'open';
	if (form.mode === 'past') return null;
	return form.mode === 'correct' ? 'done' : 'open';
}

/**
 * One maintenance entry: its fields, the open date or the weeks, the log and the history, and what can be done
 * with them. As the overview, it keeps nothing after a failed load. The forms stand beside the
 * details and hold their own values, so they stay when those change or go away.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		CloseDialogComponent,
		ConfirmDialogComponent,
		ConfirmWeeksDialogComponent,
		DateDialogComponent,
		DropWeeksDialogComponent,
		EntryEditComponent,
		EntryHeadComponent,
		IconComponent,
		LostSavesComponent,
		MaintenanceHistoryComponent,
		MaintenanceLogComponent,
		NotFoundPage,
		OpenDateComponent,
		OutageFormComponent,
		ProblemAlertComponent,
		RouterLink,
		TPipe,
		WeeklySectionComponent,
	],
	selector: 'app-maintenance-entry-page',
	styleUrl: './maintenance-entry-page.css',
	templateUrl: './maintenance-entry-page.html',
})
class MaintenanceEntryPage {
	private readonly api = inject(MaintenanceApi);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly router = inject(Router);
	private readonly session = inject(SessionStore);
	private readonly uploads = inject(AttachmentUploads);

	private readonly id = toSignal(
		inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('id') ?? '')),
		{ requireSync: true },
	);
	/** The account and the entry: what is said, asked and typed belongs to both. */
	private readonly key = computed(() => `${this.session.me()?.id ?? ''}/${this.id()}`);
	/** It was just deleted: nobody asks for it again while the overview opens. */
	private readonly deleted = linkedSignal({ computation: () => false, source: this.key });
	private readonly resource = this.api.entry(computed(() => (this.deleted() ? '' : this.id())));
	private readonly runner = new EntryRunner(this.key);
	private readonly owners = new ShownOwners();
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);

	protected readonly busy = this.runner.busy;
	protected readonly missing = computed(() => isMissing(this.resource.error()));
	protected readonly loadProblem = computed(() =>
		loadProblem(this.resource.error(), this.session.can('maintenance.manage')),
	);
	protected readonly entry = computed(() =>
		this.loadProblem() === null && this.resource.hasValue() ? this.resource.value() : null,
	);
	protected readonly loading = computed(() => this.entry() === null && this.loadProblem() === null);
	protected readonly open = computed(
		() => this.entry()?.dates.find(({ state }) => state === 'open') ?? null,
	);

	protected readonly status = this.perEntry<MessageKey | null>(null);
	/** A change moved the outage and removed the tick. */
	protected readonly announcementReset = this.perEntry(false);
	/** What the page says of the removed tick: the outage may have moved, or be gone. */
	protected readonly announcementText = computed<MessageKey>(() => {
		const date = this.open();
		return date !== null && outageStart(date) === null
			? 'maintenance.detail.announcementRemoved'
			: 'maintenance.detail.announcementReset';
	});
	/** An entry with a log can only be ended. */
	protected readonly deletable = computed(() => {
		const entry = this.entry();
		return (
			entry !== null &&
			entry.dates.every(({ state }) => state === 'open') &&
			(entry.weekly?.marks ?? []).length === 0
		);
	});
	/** The dates of a weekly entry are its old log, if it has one. */
	protected readonly logged = computed(() => {
		const entry = this.entry();
		return entry !== null && (entry.weekly === null || entry.dates.length > 0);
	});
	/** What is gone by a change from elsewhere: a date that was done, or a confirmation. */
	protected readonly gone = this.perEntry<MessageKey | null>(null);
	private readonly refusal = this.perEntry<ApiErrorCode | null>(null);
	protected readonly refusalText = computed(() => {
		const code = this.refusal();
		return code === null ? null : pageProblem(code);
	});

	protected readonly form = this.perEntry<Form | null>(null);
	private readonly formRefusal = this.perEntry<ApiErrorCode | null>(null);
	protected readonly question = this.perEntry<Question | null>(null);
	protected readonly editing = this.perEntry<MaintenanceDetail | null>(null);

	/** The open form with the entry and the date as they are now. */
	protected readonly shownForm = computed(() => {
		const form = this.form();
		if (form === null) return null;
		const entry = this.entry() ?? form.entry;
		const date = entry.dates.find(({ id }) => id === form.date?.id) ?? form.date;
		return { ...form, date, entry };
	});
	protected readonly formProblem = computed<MessageKey | null>(() => {
		const code = this.formRefusal();
		const form = this.shownForm();
		if (code === null || form === null) return null;
		// Saved again, it would be refused: say so right away.
		if (form.kind === 'confirmWeeks' || form.kind === 'dropWeeks') {
			return weeksProblem(code, form.weeks, form.entry);
		}
		const needed = stateNeeded(form);
		const closed =
			needed !== null && form.entry.dates.find(({ id }) => id === form.date?.id)?.state !== needed;
		const outdated = code === 'maintenance_changed' || code === 'maintenance_date_closed';
		return outdated && closed ? 'maintenance.dialog.closed' : actionProblem(code);
	});

	/** The entry was here, so its controls may have had the focus. */
	private readonly shown = linkedSignal<{ key: string; there: boolean }, boolean>({
		computation: ({ key, there }, previous) =>
			there || (previous?.value === true && previous.source.key === key),
		source: () => ({ key: this.key(), there: this.entry() !== null }),
	});
	private readonly returnFocus = catchLostFocus(
		() =>
			this.shown() &&
			(this.loadProblem() !== null || this.missing()) &&
			this.entry() === null &&
			this.form() === null &&
			this.editing() === null,
	);

	public constructor() {
		registerMaintenanceTexts();
		effect(() => {
			const key = this.key();
			// A failed load says nothing about the files; an entry that is gone does.
			if (!this.resource.hasValue() && !this.missing()) return;
			const entry = this.resource.hasValue() ? this.resource.value() : null;
			untracked(() => {
				this.handOn(this.owners.update(key, entry));
			});
		});
	}

	protected onHead(action: HeadAction): void {
		this.clear();
		if (action === 'edit') this.editing.set(this.entry());
		else if (action === 'resume')
			this.openForm({ kind: 'date', mode: 'resume' }, null, 'entry-end');
		else this.question.set({ kind: action });
	}

	protected askToDelete(): void {
		if (this.busy()) return;
		this.clear();
		this.question.set({ kind: 'delete' });
	}

	protected onOpenDate(action: OpenDateAction): void {
		const date = this.open();
		const opener = `open-${action}`;
		this.clear();
		if (action === 'outage') this.openForm({ kind: 'outage' }, date, opener);
		else if (action === 'done' || action === 'drop') {
			this.openForm({ kind: 'close', mode: action }, date, opener);
		} else this.openForm({ kind: 'date', mode: action }, date, opener);
	}

	protected async onRecord({ action, date }: RecordRequest): Promise<void> {
		this.clear();
		if (action === 'correct') {
			this.openForm({ kind: 'close', mode: 'correct' }, date, `record-correct-${date.id}`);
		} else if (action === 'reopen') this.question.set({ dateId: date.id, kind: 'reopen' });
		else await this.act(reportChange(this.api, date.id));
	}

	protected onWeeks({ action, weeks }: WeeksRequest): void {
		this.clear();
		if (action === 'reset') this.question.set({ kind: 'reset', weeks });
		else if (action === 'confirm') {
			this.openForm({ kind: 'confirmWeeks', weeks }, null, 'weeks-confirm');
		} else this.openForm({ kind: 'dropWeeks', weeks }, null, 'weeks-drop');
	}

	protected addPast(): void {
		this.clear();
		this.openForm({ kind: 'close', mode: 'past' }, null, 'log-past');
	}

	protected async announce(on: string | null): Promise<void> {
		const date = this.open();
		if (date !== null) await this.act(announceChange(this.api, date.id, on));
	}

	protected async confirm(question: Question): Promise<void> {
		if (question.kind === 'delete') await this.remove();
		else if (question.kind === 'end') await this.act(endChange(this.api, this.id()));
		else if (question.kind === 'reset') {
			await this.act(resetWeeksChange(this.api, this.id(), question.weeks, this.translator));
		} else await this.act(reopenChange(this.api, question.dateId));
	}

	/**
	 * @param weeks - The Mondays of weeks that are taken back.
	 * @returns What goes with them.
	 */
	protected resetText(weeks: readonly string[]): string {
		return this.i18n.translate('maintenance.weeks.resetText', {
			count: weeks.length,
			weeks: weeksText(weeks, this.translator),
		});
	}

	protected async submitConfirm(body: ConfirmWeeksBody): Promise<void> {
		const entry = this.target()?.entry;
		if (entry === undefined) return;
		const account = this.session.me()?.id;
		const attach = (id: string, files: readonly File[]): void => {
			// Uploads belong to the one who is signed in: the one who chose the files learns of it.
			if (account !== this.session.me()?.id) {
				if (account !== undefined) this.uploads.refuse({ account, name: entry.name }, files);
				return;
			}
			const owner = { id, kind: 'confirmation' as const };
			this.uploads.introduce({ ...owner, name: entry.name });
			this.uploads.add(owner, files);
		};
		await this.submit(confirmWeeksChange(this.api, entry.id, body, { attach, t: this.translator }));
	}

	protected async submitDrop(body: DropWeeksBody): Promise<void> {
		const entry = this.target()?.entry;
		if (entry === undefined) return;
		await this.submit(dropWeeksChange(this.api, entry.id, body, this.translator));
	}

	protected async submitClose(body: CloseBody): Promise<void> {
		const target = this.target();
		if (target !== null) await this.submit(closeChange(this.api, target, body));
	}

	protected async submitDate(plan: DatePlan): Promise<void> {
		const target = this.target();
		if (target !== null) await this.submit(planChange(this.api, target, plan));
	}

	protected async submitOutage(outage: Outage | null): Promise<void> {
		const target = this.target();
		if (target === null) return;
		const where = { dateId: target.dateId, locale: this.i18n.locale() };
		await this.submit(outageChange(this.api, where, outage));
	}

	protected closeForm(): void {
		const opener = this.form()?.opener;
		this.form.set(null);
		if (opener !== undefined) this.returnFocus(opener);
	}

	protected closeEditing(): void {
		this.editing.set(null);
		this.returnFocus('entry-edit');
	}

	protected showSaved(entry: MaintenanceDetail): void {
		this.editing.set(null);
		this.show(entry, { done: 'maintenance.detail.saved', focus: () => '#entry-edit' });
	}

	/**
	 * What the open form is about.
	 *
	 * @returns The entry and the date.
	 */
	private target(): { dateId: string; entry: MaintenanceDetail } | null {
		const form = this.shownForm();
		return form === null ? null : { dateId: form.date?.id ?? '', entry: form.entry };
	}

	/**
	 * A signal that starts anew with another account or entry.
	 *
	 * @param value - What it starts with.
	 * @returns The signal.
	 */
	private perEntry<T>(value: T): ReturnType<typeof linkedSignal<string, T>> {
		return linkedSignal<string, T>({ computation: () => value, source: this.key });
	}

	private clear(): void {
		this.refusal.set(null);
		this.status.set(null);
		this.announcementReset.set(false);
		this.gone.set(null);
	}

	private openForm(what: FormKind, date: MaintenanceDate | null, opener: string): void {
		const entry = this.entry();
		if (entry === null || this.busy()) return;
		this.formRefusal.set(null);
		this.form.set({ ...what, date, entry, opener, revision: entry.revision });
	}

	/**
	 * Sends what a form holds. It stays open, with everything typed, when that is refused.
	 *
	 * @param change - The change.
	 */
	private async submit(change: EntryChange): Promise<void> {
		const form = this.shownForm();
		if (form === null || this.busy()) return;
		this.clear();
		this.formRefusal.set(null);
		const result = await this.send(change, form.revision ?? form.entry.revision, form.entry.name);
		if (result?.ok === true) {
			this.form.set(null);
			this.show(result.value, change);
		} else if (result?.ok === false) {
			this.refuseForm(result.error);
		}
	}

	/**
	 * Keeps the form open with why it was refused.
	 *
	 * @param code - Why. After an outdated state the next attempt is based on what is shown by then.
	 */
	private refuseForm(code: ApiErrorCode): void {
		this.formRefusal.set(code);
		// Only after one of these is the person shown a newer state.
		if (!OUTDATED.has(code)) return;
		this.form.update((open) => (open === null ? null : { ...open, revision: null }));
	}

	/**
	 * Sends what needs no form.
	 *
	 * @param change - The change.
	 */
	private async act(change: EntryChange): Promise<void> {
		const entry = this.entry();
		if (entry === null || this.busy()) return;
		this.clear();
		const result = await this.send(change, entry.revision, entry.name);
		if (result?.ok === false) this.refusal.set(result.error);
		if (result?.ok !== true) return;
		// What it took away is wanted: the failed uploads there are of no use any more.
		for (const owner of this.owners.takenBack(entry, result.value)) this.uploads.discard(owner);
		this.show(result.value, change);
	}

	/**
	 * @param change - The change.
	 * @param revision - The revision it is based on.
	 * @param name - The name of the entry.
	 * @returns As `EntryRunner.run`.
	 */
	private async send(
		change: EntryChange,
		revision: number,
		name: string,
	): Promise<ApiResult<MaintenanceDetail> | null> {
		const field = this.i18n.translate(change.field);
		return this.runner.run(async () => change.send(revision), { field, name, text: change.text });
	}

	private async remove(): Promise<void> {
		const entry = this.entry();
		if (entry === null || this.busy()) return;
		this.clear();
		const { id, name, revision } = entry;
		const told = { field: this.i18n.translate('maintenance.detail.delete'), name, text: '' };
		const result = await this.runner.run(async () => this.api.remove(id, { revision }), told);
		if (result?.ok === false) this.refusal.set(result.error);
		if (result?.ok !== true) return;
		this.deleted.set(true);
		await this.router.navigate(['/wartung']);
	}

	/**
	 * Shows the entry a change answered at once, so that the focus finds what it made.
	 *
	 * @param entry - The entry.
	 * @param change - What the page says, and what gets the focus.
	 */
	private show(entry: MaintenanceDetail, change: Pick<EntryChange, 'done' | 'focus'>): void {
		this.resource.set(entry);
		this.status.set(change.done);
		this.announcementReset.set(entry.announcementReset === true);
		const selector = change.focus(entry);
		afterNextRender(
			() => {
				const { nativeElement: page } = this.host;
				// A confirmation may hold no week of the shown year.
				const target =
					page.querySelector<HTMLElement>(selector) ??
					page.querySelector<HTMLElement>('#weeks-title');
				target?.focus();
			},
			{ injector: this.injector },
		);
	}

	/** @param owners - What is gone with its files: nothing else would show its failed uploads. */
	private handOn(owners: readonly FileOwner[]): void {
		for (const owner of owners) this.uploads.giveUp(owner);
		const first = owners.at(0);
		if (first === undefined) return;
		this.gone.set(
			first.kind === 'confirmation'
				? 'maintenance.weeks.confirmationGone'
				: 'maintenance.detail.recordGone',
		);
	}
}

export { MaintenanceEntryPage };
