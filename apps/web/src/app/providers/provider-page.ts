/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
/* oxlint-disable import/max-dependencies -- the page puts the details, the form, the tasks and what is left of one together */
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	effect,
	type ElementRef,
	inject,
	Injector,
	linkedSignal,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
	type ApiErrorCode,
	formatBerlinDate,
	type MessageKey,
	type MessageParams,
	type Provider,
	type ProviderContact,
	providerDetailsUntil,
	type ProviderInput,
} from '@wegweiser/shared';
import { map } from 'rxjs';

import type { ApiResult } from '#/api/api-result';
import { isMissing } from '#/api/last-loaded';
import { reloader } from '#/api/reloader';
import { ProblemAlertComponent } from '#/auth/problem-alert';
import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { NotFoundPage } from '#/pages/not-found-page';
import { ConfirmDialogComponent } from '#/projects/confirm-dialog';
import { catchLostFocus } from '#/providers/lost-focus';
import { ProviderDialogComponent } from '#/providers/provider-dialog';
import { ProviderNotice } from '#/providers/provider-notice';
import { loadProblem, pageProblem } from '#/providers/provider-problem-text';
import { ProviderTasksComponent, TASKS_TITLE } from '#/providers/provider-tasks';
import { ProvidersApi } from '#/providers/providers-api';
import { type Reach, reach } from '#/providers/reach';
import { LostSavesComponent } from '#/tasks/lost-saves-list';
import { TaskReturn } from '#/tasks/task-origin';
import { IconComponent } from '#/ui/icon';

/** A text with its values. */
interface Message {
	readonly key: MessageKey;
	readonly params?: MessageParams;
}

interface ContactView extends Reach {
	readonly name: string;
	readonly role: string | null;
}

/**
 * @param contact - A contact.
 * @returns What the page shows of it.
 */
function contactView(contact: ProviderContact): ContactView {
	const { email, name, phone, role } = contact;
	return { ...reach(phone, email), name, role };
}

const hasDetails = ({ address, contacts, email, note, phone }: Provider): boolean =>
	contacts.length > 0 || [address, email, note, phone].some((detail) => detail !== null);

/**
 * One service provider with its contacts and tasks, and what can be done with it. As the list, it keeps
 * nothing after a failed load. The form stands beside the details and holds its own values, so it stays
 * when they go away.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		ConfirmDialogComponent,
		IconComponent,
		LostSavesComponent,
		NotFoundPage,
		ProblemAlertComponent,
		ProviderDialogComponent,
		ProviderTasksComponent,
		RouterLink,
		TPipe,
	],
	selector: 'app-provider-page',
	styleUrl: './provider-page.css',
	templateUrl: './provider-page.html',
})
export class ProviderPage {
	private readonly api = inject(ProvidersApi);
	private readonly i18n = inject(I18n);
	private readonly destroyRef = inject(DestroyRef);
	private readonly injector = inject(Injector);
	private readonly router = inject(Router);
	private readonly session = inject(SessionStore);
	protected readonly id = toSignal(
		inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('id') ?? '')),
		{ requireSync: true },
	);
	/** The account and the provider: what is said, asked and typed belongs to both. */
	private readonly key = computed(() => `${this.session.me()?.id ?? ''}/${this.id()}`);
	/** It was just deleted: nobody asks for it again while the list opens. */
	private readonly deleted = linkedSignal({ computation: () => false, source: this.key });
	private readonly resource = this.api.provider(computed(() => (this.deleted() ? '' : this.id())));
	private readonly statusRegion = viewChild<ElementRef<HTMLElement>>('statusRegion');
	private readonly tasks = viewChild(ProviderTasksComponent);

	protected readonly missing = computed(() => isMissing(this.resource.error()));
	private readonly loadProblem = computed(() =>
		loadProblem(
			this.resource.error(),
			this.session.can('providers.manage'),
			'providers.problem.loadOne',
		),
	);
	private readonly refusal = linkedSignal<string, ApiErrorCode | null>({
		computation: () => null,
		source: this.key,
	});
	protected readonly problem = computed<MessageKey | null>(() => {
		const refusal = this.refusal();
		const archived = (this.provider()?.archivedAt ?? null) !== null;
		return this.loadProblem() ?? (refusal === null ? null : pageProblem(refusal, archived));
	});
	protected readonly provider = computed(() =>
		this.loadProblem() === null && this.resource.hasValue() ? this.resource.value() : null,
	);
	protected readonly loading = computed(
		() => this.provider() === null && this.loadProblem() === null,
	);
	protected readonly view = computed(() => {
		const provider = this.provider();
		if (provider === null) return null;
		const { address, archivedAt, company, contacts, email, note, phone, trades } = provider;
		return {
			address,
			archived: archivedAt === null ? null : this.period(provider, archivedAt),
			company,
			contacts: contacts.map((contact) => contactView(contact)),
			note,
			trades: trades.join(', '),
			...reach(phone, email),
		};
	});

	protected readonly known = computed(() =>
		this.api.providers.hasValue() ? this.api.providers.value().providers : [],
	);
	protected readonly asking = linkedSignal<string, 'archive' | 'delete' | null>({
		computation: () => null,
		source: this.key,
	});
	protected readonly busy = signal(false);
	/** The state the form is based on. Only the person's wish replaces it, never a reload. */
	protected readonly editing = linkedSignal<string, Provider | null>({
		computation: () => null,
		source: this.key,
	});
	protected readonly formProblem = signal<ApiErrorCode | null>(null);
	protected readonly status = linkedSignal<string, Message | null>({
		computation: (_, previous) =>
			previous === undefined ? untracked(() => this.createdBefore()) : null,
		source: this.key,
	});

	/** A task that was opened here was closed: the focus went away with it. */
	private readonly returned = inject(TaskReturn).arrive(
		`/dienstleister/${this.id()}`,
		() => this.loadProblem() !== null || this.tasks()?.settled() === true,
		TASKS_TITLE,
	);
	/** The provider was here, so its controls may have had the focus. */
	private readonly shown = linkedSignal<{ key: string; there: boolean }, boolean>({
		computation: ({ key, there }, previous) =>
			there || (previous?.value === true && previous.source.key === key),
		source: () => ({ key: this.key(), there: this.provider() !== null }),
	});
	private readonly returnFocus = catchLostFocus(() => {
		const says = this.problem() !== null || this.missing();
		const lost = this.shown() || this.returned;
		return lost && says && this.provider() === null && this.editing() === null;
	});

	public constructor() {
		// The names and trades of the others may be from an earlier visit.
		this.api.providers.reload();
		if (this.status() !== null) this.focusStatus();
		// What refuses the tasks refuses the provider too: its details must not stay. Each refusal asks
		// once, and only for the provider: the tasks would be refused again.
		const { reload } = reloader(this.resource);
		effect(() => {
			if ((this.tasks()?.refusal() ?? null) !== null) reload();
		});
	}

	protected edit(): void {
		if (this.busy()) return;
		this.clear();
		this.formProblem.set(null);
		this.editing.set(this.provider());
	}

	protected closeForm(): void {
		this.editing.set(null);
		this.returnFocus('provider-edit');
	}

	protected async save(input: ProviderInput): Promise<void> {
		const base = this.editing();
		if (this.busy() || base === null) return;
		this.formProblem.set(null);
		const result = await this.run(async () =>
			this.api.update(base.id, { ...input, revision: base.revision }),
		);
		if (result === null) return;
		if (result.ok) this.showSaved();
		else this.refuseForm(result.error);
	}

	/** Hands the form the state someone else saved. */
	protected async loadLatest(): Promise<void> {
		const base = this.editing();
		if (this.busy() || base === null) return;
		this.formProblem.set(null);
		const result = await this.run(async () => this.api.latest(base.id));
		// The person may have closed the form in the meantime.
		if (result === null || this.editing() !== base) return;
		if (result.ok) this.editing.set(result.value);
		else this.formProblem.set(result.error);
	}

	protected askToDelete(): void {
		if (!this.busy()) this.asking.set('delete');
	}

	/** Archives after a question, as that starts the period, or brings back. */
	protected async pressArchive(): Promise<void> {
		if (this.busy()) return;
		if (this.provider()?.archivedAt === null) this.asking.set('archive');
		else await this.move('restore');
	}

	protected async move(to: 'archive' | 'restore'): Promise<void> {
		const id = this.id();
		if (this.busy()) return;
		this.clear();
		const result = await this.run(async () =>
			to === 'archive' ? this.api.archive(id) : this.api.restore(id),
		);
		if (result === null) return;
		if (result.ok) {
			this.status.set({
				key: to === 'archive' ? 'providers.page.archived' : 'providers.page.restored',
			});
		} else {
			this.refuse(result.error);
		}
	}

	protected async remove(company: string): Promise<void> {
		const id = this.id();
		if (this.busy()) return;
		this.clear();
		const result = await this.run(async () => this.api.remove(id));
		if (result?.ok === false) this.refuse(result.error);
		if (result?.ok !== true) return;
		this.deleted.set(true);
		const info = new ProviderNotice('deleted', company);
		await this.router.navigate(['/dienstleister'], { info });
	}

	/**
	 * Runs one change at a time.
	 *
	 * @param change - The change.
	 * @returns Its answer; null when the person left the page, or it shows another
	 * provider or account by now.
	 */
	private async run<T>(change: () => Promise<ApiResult<T>>): Promise<ApiResult<T> | null> {
		const key = this.key();
		this.busy.set(true);
		const result = await change();
		this.busy.set(false);
		return !this.destroyRef.destroyed && key === this.key() ? result : null;
	}

	private showSaved(): void {
		this.editing.set(null);
		this.status.set({ key: 'providers.page.saved' });
		this.focusStatus();
	}

	/** @param code - The code of a refused save. The form stays with everything typed. */
	private refuseForm(code: ApiErrorCode): void {
		this.formProblem.set(code);
		// The page behind the form shows what is true now.
		if (code === 'provider_changed' || code === 'not_found') this.api.reload();
	}

	private clear(): void {
		this.refusal.set(null);
		this.status.set(null);
	}

	private refuse(code: ApiErrorCode): void {
		this.refusal.set(code);
		this.api.reload();
	}

	/**
	 * @param provider - An archived provider.
	 * @param archivedAt - When it was archived.
	 * @returns What the banner says about its details.
	 */
	private period(provider: Provider, archivedAt: string): Message {
		const until = providerDetailsUntil(new Date(archivedAt));
		const params = { date: formatBerlinDate(until, this.i18n.locale()) };
		if (until >= new Date()) return { key: 'providers.page.periodUntil', params };
		return {
			key: hasDetails(provider) ? 'providers.page.periodOver' : 'providers.page.periodDeleted',
			params,
		};
	}

	private createdBefore(): Message | null {
		const info: unknown = this.router.currentNavigation()?.extras.info;
		return info instanceof ProviderNotice && info.done === 'created'
			? { key: 'providers.page.created', params: { company: info.company } }
			: null;
	}

	/** The control that had the focus is gone: the message takes it. */
	private focusStatus(): void {
		afterNextRender(
			() => {
				this.statusRegion()?.nativeElement.focus();
			},
			{ injector: this.injector },
		);
	}
}
