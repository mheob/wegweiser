/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	inject,
	input,
	linkedSignal,
	output,
	signal,
	untracked,
} from '@angular/core';
import {
	type ApiErrorCode,
	type MaintenanceDetail,
	type MaintenanceInput,
	richTextToPlainText,
} from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { lostChange } from '#/maintenance/entry-runner';
import { MaintenanceApi } from '#/maintenance/maintenance-api';
import {
	MaintenanceDialogComponent,
	type MaintenanceFormValue,
} from '#/maintenance/maintenance-dialog';
import { ProvidersApi } from '#/providers/providers-api';
import { LostSaves } from '#/tasks/lost-saves';

/**
 * @param fields - What the form sends.
 * @param fields.name - The name.
 * @param fields.note - The note.
 * @param fields.place - The place.
 * @returns The texts a person typed into it.
 */
function typedText({ name, note, place }: MaintenanceInput): string {
	return [name, place, note === null ? '' : richTextToPlainText(note)].filter(Boolean).join(' · ');
}

/**
 * The form of an entry that exists: it brings the lists of the form, saves, and loads the state
 * someone else saved when the person asks for it.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [MaintenanceDialogComponent],
	selector: 'app-entry-edit',
	template: `<app-maintenance-dialog
		[busy]="busy()"
		[entry]="base()"
		[listsFailed]="listsFailed()"
		[people]="people()"
		[places]="places()"
		[problem]="problem()"
		[providers]="providers()"
		(submitted)="save($event)"
		(latestWanted)="loadLatest()"
		(dismissed)="dismissed.emit()"
	/>`,
})
class EntryEditComponent {
	/** The entry as the form opens. */
	public readonly entry = input.required<MaintenanceDetail>();

	public readonly dismissed = output();
	public readonly saved = output<MaintenanceDetail>();

	private readonly api = inject(MaintenanceApi);
	private readonly providersApi = inject(ProvidersApi);
	private readonly destroyRef = inject(DestroyRef);
	private readonly i18n = inject(I18n);
	private readonly lostSaves = inject(LostSaves);
	private readonly session = inject(SessionStore);

	/** The state the form is based on. Only the person's wish replaces it, never a reload. */
	protected readonly base = linkedSignal<string, MaintenanceDetail>({
		computation: () => untracked(this.entry),
		source: () => this.entry().id,
	});
	protected readonly busy = signal(false);
	protected readonly problem = signal<ApiErrorCode | null>(null);

	protected readonly people = computed(() =>
		this.api.people.hasValue() ? this.api.people.value().people : [],
	);
	protected readonly providers = computed(() =>
		this.providersApi.providers.hasValue() ? this.providersApi.providers.value().providers : [],
	);
	protected readonly places = computed(() => {
		const entries = this.api.entries.hasValue() ? this.api.entries.value().entries : [];
		return [...new Set(entries.map(({ place }) => place))];
	});
	protected readonly listsFailed = computed(
		() =>
			this.api.people.error() !== undefined || this.providersApi.providers.error() !== undefined,
	);

	public constructor() {
		// The lists may be from an earlier visit, and they change elsewhere.
		this.api.entries.reload();
		this.api.people.reload();
		this.providersApi.providers.reload();
	}

	protected async save({ input: fields }: MaintenanceFormValue): Promise<void> {
		const { id, name, revision } = this.base();
		const account = this.session.me()?.id;
		const told = {
			field: this.i18n.translate('maintenance.form.editTitle'),
			name,
			text: typedText(fields),
		};
		await this.run(
			async () => this.api.update(id, { ...(fields satisfies MaintenanceInput), revision }),
			(entry) => {
				this.saved.emit(entry);
			},
			// The form is gone, so what was typed waits for its owner.
			(code) => {
				if (account !== undefined && account === this.session.me()?.id) {
					this.lostSaves.add(lostChange(code, account, told));
				}
			},
		);
	}

	protected async loadLatest(): Promise<void> {
		const { id } = this.base();
		await this.run(
			async () => this.api.latest(id),
			(entry) => {
				this.base.set(entry);
			},
		);
	}

	private async run(
		send: () => ReturnType<MaintenanceApi['latest']>,
		done: (entry: MaintenanceDetail) => void,
		lost?: (code: ApiErrorCode) => void,
	): Promise<void> {
		if (this.busy()) return;
		this.busy.set(true);
		this.problem.set(null);
		const result = await send();
		// The person may have left, or closed the form.
		if (this.destroyRef.destroyed) {
			if (!result.ok) lost?.(result.error);
			return;
		}
		this.busy.set(false);
		if (result.ok) done(result.value);
		else this.problem.set(result.error);
	}
}

export { EntryEditComponent };
