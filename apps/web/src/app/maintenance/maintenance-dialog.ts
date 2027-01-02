/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types and the shared types are mutable */
import type { ElementRef } from '@angular/core';
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	Injector,
	input,
	linkedSignal,
	output,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import {
	type ApiErrorCode,
	isWeekly,
	type ListedProvider,
	MAINTENANCE_KINDS,
	MAINTENANCE_PERFORMERS,
	type MaintenanceEntry,
	type MaintenanceInput,
	type MaintenancePeopleResponse,
	type RichText,
} from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { KIND_KEYS, PERFORMER_KEYS } from '#/maintenance/interval-text';
import {
	checkDraft,
	chooseKind,
	type DraftField,
	draftOf,
	isChanged,
	type MaintenanceDraft,
} from '#/maintenance/maintenance-draft';
import { formProblem } from '#/maintenance/maintenance-problem-text';
import { ConfirmDialogComponent } from '#/projects/confirm-dialog';
import { isComposing } from '#/providers/composing';
import { RichTextEditorComponent } from '#/rich-text/rich-text-editor';
import { IconComponent } from '#/ui/icon';

/** What the form sends; the page adds the revision for a change. */
interface MaintenanceFormValue {
	readonly input: MaintenanceInput;
	/** The first date of a new entry, else empty. */
	readonly due: string;
}

type TextField = 'announceDays' | 'count' | 'due' | 'name' | 'place' | 'providerId';

const UNITS = [
	{ key: 'maintenance.form.unitOnce', value: 'once' },
	{ key: 'maintenance.form.unitWeekly', value: 'weekly' },
	{ key: 'maintenance.form.unitWeek', value: 'week' },
	{ key: 'maintenance.form.unitMonth', value: 'month' },
	{ key: 'maintenance.form.unitYear', value: 'year' },
] as const;

/**
 * The form of a maintenance entry. It opens as a modal dialog when it is created and reports with
 * `dismissed` when it was closed. The page closes it by removing it after a success; a refusal comes
 * back as `problem` and the dialog stays open.
 *
 * As the form of a provider, whose frame it shares: it holds the typed values itself, another
 * `entry` reaches the fields only after the person asked for it (`latestWanted`), and closing a
 * changed form asks first.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { '(keydown.escape)': 'escape($event)' },
	imports: [
		ConfirmDialogComponent,
		IconComponent,
		ProblemAlertComponent,
		// Used only inside `@defer`, so the editor is a chunk of its own.
		RichTextEditorComponent,
		TPipe,
	],
	selector: 'app-maintenance-dialog',
	styleUrls: ['../providers/provider-dialog.css', './maintenance-dialog.css'],
	templateUrl: './maintenance-dialog.html',
})
class MaintenanceDialogComponent {
	public readonly busy = input(false);
	/** The entry to edit; null creates one. */
	public readonly entry = input.required<MaintenanceEntry | null>();
	/** Whether the providers or the people could not be loaded. */
	public readonly listsFailed = input(false);
	public readonly people = input<MaintenancePeopleResponse['people']>([]);
	/** The places in use, offered as suggestions. */
	public readonly places = input<readonly string[]>([]);
	public readonly problem = input<ApiErrorCode | null>(null);
	public readonly providers = input<readonly ListedProvider[]>([]);

	public readonly dismissed = output();
	/** The person wants the state someone else saved: the page hands it in as `entry`. */
	public readonly latestWanted = output();
	public readonly submitted = output<MaintenanceFormValue>();

	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

	/** The form as it was filled last. */
	private readonly base = signal<MaintenanceDraft | null>(null);
	/** The fields a save was refused for: an error shows there until the field is right. */
	private readonly refused = signal<ReadonlySet<DraftField>>(new Set());
	private readonly waitsForLatest = signal(false);
	protected readonly loadingLatest = computed(() => this.busy() && this.waitsForLatest());
	/** The person answered the question, or nothing would be lost. */
	private mayClose = false;
	/** The person set the report themselves, so the kind leaves it. */
	private reportTouched = false;

	protected readonly kinds = MAINTENANCE_KINDS.map((value) => ({ key: KIND_KEYS[value], value }));
	protected readonly performers = MAINTENANCE_PERFORMERS.map((value) => ({
		key: PERFORMER_KEYS[value],
		value,
	}));
	protected readonly draft = signal(draftOf(null));
	/** The question on top of the form, and whether it was answered with yes. */
	protected readonly asking = signal<'discard' | 'latest' | null>(null);
	private agreed = false;
	protected readonly refilled = signal(false);

	/** Those in use, and the one of this entry even when it is archived. */
	protected readonly providerOptions = computed(() => {
		const chosen = this.draft().providerId;
		const options = this.providers()
			.filter(({ archivedAt, id }) => archivedAt === null || id === chosen)
			.map(({ archivedAt, company, id }) => ({ archived: archivedAt !== null, company, id }));
		const own = this.entry()?.provider;
		return own && !options.some(({ id }) => id === own.id) ? [...options, own] : options;
	});
	/** Who can be chosen, and who is chosen already. */
	protected readonly personOptions = computed(() => {
		const people = this.people();
		const others = (this.entry()?.responsible ?? []).filter(
			(person) => !people.some(({ id }) => id === person.id),
		);
		const chosen = new Set(this.draft().responsibleIds);
		return [...people, ...others].map(({ id, name }) => ({ checked: chosen.has(id), id, name }));
	});
	protected readonly weekly = computed(() => this.draft().unit === 'weekly');
	/** A stored entry stays weekly, or not: its log would not fit the other kind. */
	protected readonly units = computed(() => {
		const entry = this.entry();
		if (entry === null) return UNITS;
		const weekly = isWeekly(entry.interval);
		return UNITS.filter(({ value }) => (value === 'weekly') === weekly);
	});
	protected readonly problemKey = computed(() => {
		const code = this.problem();
		return code === null ? null : formProblem(code);
	});
	/**
	 * Someone else saved. It stays so until their state is in the form: a new attempt clears the
	 * problem first, and it may fail.
	 */
	protected readonly outdated = linkedSignal<ApiErrorCode | null, boolean>({
		computation: (code, previous) =>
			code === 'maintenance_changed' ||
			((code === null || code === 'request_failed') && previous?.value === true),
		source: this.problem,
	});
	protected readonly problems = computed<ReadonlyMap<string, string>>(() => {
		const refused = this.refused();
		if (refused.size === 0) return new Map();
		return new Map(
			[...checkDraft(this.draft(), this.entry() === null).problems]
				.filter(([field]) => refused.has(field))
				.map(([field, { key, params }]) => [field, this.i18n.translate(key, params)]),
		);
	});

	public constructor() {
		effect(() => {
			const entry = this.entry();
			untracked(() => {
				if (this.base() === null) this.fill(entry);
				else if (this.waitsForLatest()) this.refill(entry);
			});
		});
		// A choice was refused: what the reloaded lists no longer offer is taken back, else every
		// further save is refused too. A list that failed to load says nothing about that.
		effect(() => {
			const people = this.people();
			const providers = this.providers();
			if (this.problem() !== 'not_assignable' || this.listsFailed()) return;
			untracked(() => {
				this.dropUnassignable(people, providers);
			});
		});
		afterNextRender(() => {
			this.open();
			this.dialog().nativeElement.querySelector<HTMLElement>('#maintenance-name')?.focus();
		});
	}

	protected edit(field: TextField, target: EventTarget | null): void {
		if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) {
			this.patch({ [field]: target.value });
		}
	}

	protected editKind(target: EventTarget | null): void {
		if (!(target instanceof HTMLSelectElement)) return;
		const kind = MAINTENANCE_KINDS.find((value) => value === target.value);
		if (kind !== undefined) this.patch(chooseKind(this.draft(), kind, this.reportTouched));
	}

	protected editPerformer(target: EventTarget | null): void {
		if (!(target instanceof HTMLSelectElement)) return;
		const performer = MAINTENANCE_PERFORMERS.find((value) => value === target.value);
		if (performer !== undefined) this.patch({ performer });
	}

	protected editUnit(target: EventTarget | null): void {
		if (!(target instanceof HTMLSelectElement)) return;
		const unit = UNITS.find(({ value }) => value === target.value)?.value;
		if (unit !== undefined) this.patch({ unit });
	}

	protected editReport(target: EventTarget | null): void {
		if (!(target instanceof HTMLInputElement)) return;
		this.reportTouched = true;
		this.patch({ reportExpected: target.checked });
	}

	protected editOutage(target: EventTarget | null): void {
		if (target instanceof HTMLInputElement) this.patch({ outage: target.checked });
	}

	protected editPerson(id: string, target: EventTarget | null): void {
		if (!(target instanceof HTMLInputElement)) return;
		const others = this.draft().responsibleIds.filter((chosen) => chosen !== id);
		this.patch({ responsibleIds: target.checked ? [...others, id] : others });
	}

	protected editNote(note: RichText | null): void {
		this.patch({ note });
	}

	protected submit(event: Event): void {
		event.preventDefault();
		if (this.busy()) return;
		this.waitsForLatest.set(false);
		const { due, input: entry, problems } = checkDraft(this.draft(), this.entry() === null);
		this.refused.set(new Set(problems.keys()));
		if (entry === null) this.focusLater('[aria-invalid="true"]');
		else this.submitted.emit({ due, input: entry });
	}

	/** Asks before something typed is lost, else closes. */
	protected cancel(): void {
		if (this.busy()) return;
		if (this.changed()) this.asking.set('discard');
		else this.close();
	}

	/**
	 * Escape in the form, handled here as in the form of a provider. Escape in the question above
	 * closes that alone.
	 *
	 * @param event - The key press.
	 */
	protected escape(event: Event): void {
		const { target } = event;
		if (isComposing(event)) return;
		if (target instanceof Node && this.dialog().nativeElement.contains(target)) {
			this.closeRequest(event);
		}
	}

	/**
	 * Any other wish to close, such as the back gesture of a phone.
	 *
	 * @param event - The `cancel` event of the dialog.
	 */
	protected closeRequest(event: Event): void {
		event.preventDefault();
		this.cancel();
	}

	/** The dialog closed. When nobody agreed to that, it opens again with everything typed. */
	protected closed(): void {
		if (this.mayClose || (!this.busy() && !this.changed())) {
			this.dismissed.emit();
			return;
		}
		this.open();
		this.cancel();
	}

	protected askForLatest(): void {
		if (this.busy()) return;
		if (this.changed()) this.asking.set('latest');
		else this.wantLatest();
	}

	protected agree(): void {
		this.agreed = true;
	}

	/** The question closed. Only now can the focus go back to the page or into the form. */
	protected answered(): void {
		const question = this.asking();
		const { agreed } = this;
		this.asking.set(null);
		this.agreed = false;
		if (!agreed) return;
		if (question === 'latest') this.wantLatest();
		else this.close();
	}

	/**
	 * What the entry has already stays: only a new choice is refused.
	 *
	 * @param people - Who can be chosen now.
	 * @param providers - The providers as they are now.
	 */
	private dropUnassignable(
		people: MaintenancePeopleResponse['people'],
		providers: readonly ListedProvider[],
	): void {
		const own = this.entry();
		const known = new Set([...people, ...(own?.responsible ?? [])].map(({ id }) => id));
		const { providerId, responsibleIds } = this.draft();
		const offered =
			providerId === own?.provider?.id ||
			providers.some(({ archivedAt, id }) => id === providerId && archivedAt === null);
		this.patch({
			providerId: offered ? providerId : '',
			responsibleIds: responsibleIds.filter((id) => known.has(id)),
		});
	}

	private patch(changes: Partial<MaintenanceDraft>): void {
		this.draft.update((draft) => ({ ...draft, ...changes }));
		this.refilled.set(false);
	}

	private wantLatest(): void {
		this.waitsForLatest.set(true);
		this.latestWanted.emit();
	}

	private changed(): boolean {
		const base = this.base();
		return base !== null && isChanged(this.draft(), base);
	}

	private fill(entry: MaintenanceEntry | null): void {
		const draft = draftOf(entry);
		this.base.set(draft);
		this.draft.set(draft);
		this.refused.set(new Set());
		// A stored choice is the person's own.
		this.reportTouched = entry !== null;
	}

	private refill(entry: MaintenanceEntry | null): void {
		this.waitsForLatest.set(false);
		this.fill(entry);
		this.outdated.set(false);
		this.refilled.set(true);
		this.focusLater('#maintenance-name');
	}

	private open(): void {
		const dialog = this.dialog().nativeElement;
		if (!dialog.open) dialog.showModal();
	}

	private close(): void {
		this.mayClose = true;
		this.dialog().nativeElement.close();
	}

	/** @param selector - What gets the focus once the form shows its new state. */
	private focusLater(selector: string): void {
		afterNextRender(
			() => {
				this.dialog().nativeElement.querySelector<HTMLElement>(selector)?.focus();
			},
			{ injector: this.injector },
		);
	}
}

export type { MaintenanceFormValue };
export { MaintenanceDialogComponent };
