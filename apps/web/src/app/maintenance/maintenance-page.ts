/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types and the shared types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	type ElementRef,
	inject,
	linkedSignal,
	signal,
	viewChild,
	afterNextRender,
	Injector,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
	type ApiErrorCode,
	type AttentionPoint,
	type MaintenanceDate,
	type MaintenanceInput,
	MAINTENANCE_KINDS,
	MAINTENANCE_PERFORMERS,
	type MessageKey,
	type Moment,
	outageStart,
	registerMaintenanceTexts,
	type Translator,
} from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { lostChange, typedText } from '#/maintenance/entry-runner';
import {
	intervalText,
	KIND_KEYS,
	PERFORMER_KEYS,
	performerText,
} from '#/maintenance/interval-text';
import { MaintenanceApi } from '#/maintenance/maintenance-api';
import {
	MaintenanceDialogComponent,
	type MaintenanceFormValue,
} from '#/maintenance/maintenance-dialog';
import {
	groupMaintenance,
	type MaintenanceFilter,
	type PlaceRow,
} from '#/maintenance/maintenance-groups';
import { loadProblem } from '#/maintenance/maintenance-problem-text';
import {
	type DateStatus,
	dateStatus,
	MaintenanceStatusChipComponent,
} from '#/maintenance/maintenance-status-chip';
import { catchLostFocus } from '#/providers/lost-focus';
import { ProvidersApi } from '#/providers/providers-api';
import { formatDue, todayInBerlin } from '#/tasks/due-date';
import { LostSaves } from '#/tasks/lost-saves';
import { LostSavesComponent } from '#/tasks/lost-saves-list';
import { IconComponent } from '#/ui/icon';

/** An entry as the list by place shows it. */
interface ShownRow {
	readonly ended: boolean;
	readonly id: string;
	readonly interval: string;
	readonly last: { readonly status: DateStatus; readonly text: string } | null;
	readonly name: string;
	readonly next: string | null;
	readonly performer: string;
}

const NO_FILTER: MaintenanceFilter = { ended: false, kind: '', performer: '' };

/**
 * The overview of the maintenance: what needs someone, what is ahead in the next 90 days, and all
 * entries by place, with filters, and the form that creates one. It keeps nothing after a failed
 * load.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		IconComponent,
		LostSavesComponent,
		MaintenanceDialogComponent,
		MaintenanceStatusChipComponent,
		ProblemAlertComponent,
		RouterLink,
		TPipe,
	],
	selector: 'app-maintenance-page',
	styleUrl: './maintenance-page.css',
	templateUrl: './maintenance-page.html',
})
class MaintenancePage {
	private readonly api = inject(MaintenanceApi);
	private readonly providersApi = inject(ProvidersApi);
	private readonly i18n = inject(I18n);
	private readonly destroyRef = inject(DestroyRef);
	private readonly injector = inject(Injector);
	private readonly lostSaves = inject(LostSaves);
	private readonly session = inject(SessionStore);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);

	private readonly account = computed(() => this.session.me()?.id);

	/** What was chosen and typed belongs to the account, as the lists do. */
	protected readonly filter = linkedSignal({ computation: () => NO_FILTER, source: this.account });
	protected readonly creating = linkedSignal({ computation: () => false, source: this.account });
	/** The name of the entry created last. */
	protected readonly created = linkedSignal<string | undefined, string | null>({
		computation: () => null,
		source: this.account,
	});
	protected readonly busy = signal(false);
	protected readonly formProblem = signal<ApiErrorCode | null>(null);
	private readonly notice = viewChild.required<ElementRef<HTMLElement>>('notice');

	protected readonly kinds = MAINTENANCE_KINDS.map((value) => ({ key: KIND_KEYS[value], value }));
	protected readonly performers = MAINTENANCE_PERFORMERS.map((value) => ({
		key: PERFORMER_KEYS[value],
		value,
	}));

	protected readonly problem = computed<MessageKey | null>(() =>
		loadProblem(this.api.entries.error(), this.session.can('maintenance.manage')),
	);
	protected readonly mayCreate = computed(() => this.problem() !== 'maintenance.problem.forbidden');
	protected readonly loading = computed(
		() => this.problem() === null && !this.api.entries.hasValue(),
	);
	protected readonly entries = computed(() =>
		this.problem() === null && this.api.entries.hasValue() ? this.api.entries.value().entries : [],
	);
	protected readonly empty = computed(
		() => this.problem() === null && !this.loading() && this.entries().length === 0,
	);
	private readonly groups = computed(() =>
		groupMaintenance(this.entries(), this.filter(), todayInBerlin(new Date())),
	);
	protected readonly count = computed(() => this.groups().count);
	/** Nothing is shown for the one reason that every entry is ended and the switch is off. */
	protected readonly onlyEnded = computed(() => {
		const { kind, performer } = this.filter();
		return (
			kind === '' && performer === '' && this.entries().every(({ endedAt }) => endedAt !== null)
		);
	});

	protected readonly toDo = computed(() =>
		this.groups().toDo.map(({ date, entry, point }) => ({
			detail: this.toDoText(point, date),
			entryId: entry.id,
			followUp: point.kind === 'overdue' && entry.performer === 'property_management',
			id: `${date.id}-${point.kind}`,
			name: entry.name,
			performer: performerText(entry, this.translator),
			status: point.kind,
		})),
	);
	protected readonly ahead = computed(() =>
		this.groups().ahead.map(({ appointment, date, entry }) => ({
			detail: this.plannedText({ appointment, due: date.due }),
			entryId: entry.id,
			id: date.id,
			name: entry.name,
			performer: performerText(entry, this.translator),
			status: dateStatus(entry, { ...date, appointment }),
		})),
	);
	protected readonly places = computed(() =>
		this.groups().byPlace.map(({ place, rows }) => ({
			place,
			rows: rows.map((row) => this.row(row)),
		})),
	);
	/** Every place in use, for the form. */
	protected readonly placesInUse = computed(() => [
		...new Set(this.entries().map(({ place }) => place)),
	]);

	protected readonly people = computed(() =>
		this.api.people.hasValue() ? this.api.people.value().people : [],
	);
	protected readonly providers = computed(() =>
		this.providersApi.providers.hasValue() ? this.providersApi.providers.value().providers : [],
	);
	protected readonly listsFailed = computed(
		() =>
			this.api.people.error() !== undefined || this.providersApi.providers.error() !== undefined,
	);

	/** The list was here, so its controls may have had the focus. */
	private readonly shown = linkedSignal<{ account: string | undefined; there: boolean }, boolean>({
		computation: ({ account, there }, previous) =>
			there || (previous?.value === true && previous.source.account === account),
		source: () => ({
			account: this.account(),
			there: this.problem() === null && !this.loading(),
		}),
	});
	private readonly returnFocus = catchLostFocus(
		() => this.shown() && this.problem() !== null && !this.creating(),
	);

	public constructor() {
		registerMaintenanceTexts();
		// The lists may be from an earlier visit, and they change elsewhere. The resources' own reload
		// asks nothing more while a first load is on its way.
		this.api.entries.reload();
		this.api.people.reload();
		this.providersApi.providers.reload();
	}

	protected openForm(): void {
		this.created.set(null);
		this.formProblem.set(null);
		this.creating.set(true);
	}

	protected closeForm(): void {
		this.creating.set(false);
		this.returnFocus('maintenance-create');
	}

	protected async create({ due, input }: MaintenanceFormValue): Promise<void> {
		if (this.busy()) return;
		const account = this.account();
		this.busy.set(true);
		this.formProblem.set(null);
		const result = await this.api.create({ ...input, due });
		this.busy.set(false);
		// The person may be on another page by now, or be another one.
		if (this.destroyRef.destroyed && !result.ok) this.keepRefused(result.error, account, input);
		if (this.destroyRef.destroyed || account !== this.account()) return;
		if (result.ok) this.showCreated(input.name);
		else this.formProblem.set(result.error);
	}

	/**
	 * The form is gone with the page, so what was typed waits for its owner.
	 *
	 * @param code - Why it was refused.
	 * @param account - Who sent it.
	 * @param input - What the form sent.
	 */
	private keepRefused(
		code: ApiErrorCode,
		account: string | undefined,
		input: MaintenanceInput,
	): void {
		if (account === undefined || account !== this.account()) return;
		const told = {
			field: this.i18n.translate('maintenance.form.createTitle'),
			name: input.name,
			text: typedText(input),
		};
		this.lostSaves.add(lostChange(code, account, told));
	}

	private showCreated(name: string): void {
		this.creating.set(false);
		this.created.set(name);
		// The dialog goes away with its focus: the message takes it.
		afterNextRender(
			() => {
				this.notice().nativeElement.focus();
			},
			{ injector: this.injector },
		);
	}

	protected chooseKind(target: EventTarget | null): void {
		if (!(target instanceof HTMLSelectElement)) return;
		const kind = MAINTENANCE_KINDS.find((value) => value === target.value) ?? '';
		this.filter.update((filter) => ({ ...filter, kind }));
	}

	protected choosePerformer(target: EventTarget | null): void {
		if (!(target instanceof HTMLSelectElement)) return;
		const performer = MAINTENANCE_PERFORMERS.find((value) => value === target.value) ?? '';
		this.filter.update((filter) => ({ ...filter, performer }));
	}

	protected showEnded(target: EventTarget | null): void {
		if (!(target instanceof HTMLInputElement)) return;
		const { checked } = target;
		this.filter.update((filter) => ({ ...filter, ended: checked }));
	}

	private row({ entry, last, next }: PlaceRow): ShownRow {
		return {
			ended: entry.endedAt !== null,
			id: entry.id,
			interval: intervalText(entry.interval, this.translator),
			last:
				last?.doneOn === undefined || last.doneOn === null
					? null
					: { status: dateStatus(entry, last), text: this.day('maintenance.doneOn', last.doneOn) },
			name: entry.name,
			next: next === null ? null : this.plannedText(next),
			performer: performerText(entry, this.translator),
		};
	}

	private day(key: MessageKey, day: string): string {
		return this.i18n.translate(key, { date: formatDue(day, this.i18n.locale()) });
	}

	/**
	 * @param date - An open date.
	 * @param date.appointment - Its appointment, if it counts.
	 * @param date.due - Its due date.
	 * @returns Its appointment, else its due date.
	 */
	private plannedText({ appointment, due }: Pick<MaintenanceDate, 'appointment' | 'due'>): string {
		return appointment === null ? this.day('maintenance.due', due) : this.at(appointment);
	}

	private at({ date, time }: Moment): string {
		if (time === null) return this.day('maintenance.on', date);
		const values = { date: formatDue(date, this.i18n.locale()), time };
		return this.i18n.translate('maintenance.at', values);
	}

	/**
	 * @param date - A date with an outage that is to be announced.
	 * @param by - The last day to announce it.
	 * @returns When the outage starts and until when to announce it.
	 */
	private announceText(date: MaintenanceDate, by: string): string {
		const locale = this.i18n.locale();
		const start = outageStart(date);
		return this.i18n.translate('maintenance.announceOutage', {
			date: formatDue(by, locale),
			start: start === null ? '' : formatDue(start, locale),
		});
	}

	private toDoText({ kind, on }: AttentionPoint, date: MaintenanceDate): string {
		if (kind === 'announce') return this.announceText(date, on);
		if (kind === 'report_missing') return this.day('maintenance.doneOn', on);
		return this.day('maintenance.due', date.due);
	}
}

export { MaintenancePage };
