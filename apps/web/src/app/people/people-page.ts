/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	ElementRef,
	inject,
	Injector,
	signal,
	viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
	ApiErrorCode,
	InvitationLinkResponse,
	InviteRequest,
	Person,
	SetRolesRequest,
	Translator,
} from '@wegweiser/shared';
import { roleLabelKey } from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { SessionStore } from '#/auth/session-store';
import { InfoHint } from '#/help/info-hint';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { AnonymizeDialogComponent } from '#/people/anonymize-dialog';
import { LinkPanelComponent } from '#/people/link-panel';
import { PeopleApi } from '#/people/people-api';
import { peopleProblemText } from '#/people/people-problem-text';
import { PersonDialogComponent } from '#/people/person-dialog';
import { personStatus } from '#/people/person-status';
import { IconComponent } from '#/ui/icon';

/** What the person dialog is open for. */
type DialogState =
	| { readonly mode: 'invite' }
	| { readonly mode: 'roles'; readonly person: Person };

/** The change a confirmation dialog asks about. */
interface Confirmation {
	readonly kind: 'deactivate' | 'reset';
	readonly person: Person;
}

/** The link of the last change, with the name of the person it is for. */
interface ShownLink {
	readonly name: string;
	readonly result: InvitationLinkResponse;
}

/** The message of the last change that shows no link. */
type Done =
	| { readonly key: 'people.anonymize.done'; readonly params?: undefined }
	| {
			readonly key: 'people.done.deactivated' | 'people.done.roles';
			readonly params: { readonly name: string };
	  };

/** The codes that say the list on screen is out of date. */
const STALE_CODES: ReadonlySet<ApiErrorCode> = new Set([
	'not_deactivated',
	'person_active',
	'person_deactivated',
]);

/**
 * The people of the WEG, for admins: invite, change roles, reset access, deactivate, reactivate, delete the
 * data of a deactivated person. It
 * only offers what the API accepts for the person's state: no reset or deactivation of one's own
 * account, no reset of a deactivated person, no reactivation of an active one.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		AnonymizeDialogComponent,
		IconComponent,
		InfoHint,
		LinkPanelComponent,
		PersonDialogComponent,
		ProblemAlertComponent,
		RouterLink,
		TPipe,
	],
	selector: 'app-people-page',
	styleUrl: './people-page.css',
	templateUrl: './people-page.html',
})
export class PeoplePage {
	private readonly api = inject(PeopleApi);
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly session = inject(SessionStore);
	/**
	 * `I18n.translate` as one function that stays the same, for the helpers that take a translator.
	 *
	 * @param key - The message key.
	 * @param params - The values of the message.
	 * @returns The text.
	 */
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);

	private readonly confirmDialog =
		viewChild.required<ElementRef<HTMLDialogElement>>('confirmDialog');
	private readonly linkPanel = viewChild<LinkPanelComponent>('linkPanel');
	private readonly pageAlert = viewChild<ProblemAlertComponent>('pageAlert');
	private readonly statusRegion = viewChild.required<ElementRef<HTMLElement>>('statusRegion');
	/** The refusals as codes, so the text follows a change of the language. */
	private readonly dialogProblemCode = signal<ApiErrorCode | null>(null);
	private readonly problemCode = signal<ApiErrorCode | null>(null);

	protected readonly busy = signal(false);
	protected readonly confirmation = signal<Confirmation | null>(null);
	protected readonly dialog = signal<DialogState | null>(null);
	protected readonly done = signal<Done | null>(null);
	protected readonly link = signal<ShownLink | null>(null);
	/** The person whose data the open dialog deletes. */
	protected readonly toAnonymize = signal<Person | null>(null);
	protected readonly dialogProblem = computed(() => this.textOf(this.dialogProblemCode()));
	protected readonly listProblem = computed(() =>
		this.api.people.error() === undefined
			? null
			: peopleProblemText('request_failed', this.translator),
	);
	protected readonly problem = computed(() => this.textOf(this.problemCode()));
	protected readonly loading = computed(
		() => !this.api.people.hasValue() && this.api.people.error() === undefined,
	);
	protected readonly rows = computed(() => {
		const people = this.api.people.hasValue() ? this.api.people.value().people : [];
		const ownId = this.session.me()?.id;
		const locale = this.i18n.locale();
		return people.map((person) => {
			const own = person.id === ownId;
			const deactivated = person.state === 'deactivated';
			return {
				canAnonymize: !own && deactivated,
				canDeactivate: !own && !deactivated,
				canReactivate: !own && deactivated,
				canReset: !own && !deactivated,
				person,
				roles: person.roles.map((role) => roleLabelKey(role)),
				status: personStatus(person, locale),
			};
		});
	});

	protected openInvite(): void {
		this.dialogProblemCode.set(null);
		this.dialog.set({ mode: 'invite' });
	}

	protected openRoles(person: Person): void {
		this.dialogProblemCode.set(null);
		this.dialog.set({ mode: 'roles', person });
	}

	protected dialogDismissed(): void {
		this.dialog.set(null);
	}

	protected async submitDialog(
		state: DialogState,
		input: InviteRequest | SetRolesRequest,
	): Promise<void> {
		await this.run(async () => {
			if (state.mode === 'invite' && 'name' in input) {
				const result = await this.api.invite(input);
				if (result.ok) this.linkAfterDialog(input.name, result.value);
				else this.dialogFailed(result.error);
			} else if (state.mode === 'roles') {
				const result = await this.api.setRoles(state.person.id, input.roles);
				if (result.ok) {
					this.dialog.set(null);
					this.done.set({ key: 'people.done.roles', params: { name: state.person.name } });
					this.focusRolesButton(state.person.id);
				} else this.dialogFailed(result.error);
			}
		});
	}

	protected askReset(person: Person): void {
		this.askConfirm({ kind: 'reset', person });
	}

	protected askDeactivate(person: Person): void {
		this.askConfirm({ kind: 'deactivate', person });
	}

	protected async confirm(): Promise<void> {
		const pending = this.confirmation();
		if (pending === null) return;
		await this.run(async () => {
			const { id, name } = pending.person;
			if (pending.kind === 'reset') {
				const result = await this.api.reset(id);
				this.confirmDialog().nativeElement.close();
				if (result.ok) this.showLink(name, result.value);
				else this.showProblem(result.error);
			} else {
				const result = await this.api.deactivate(id);
				this.confirmDialog().nativeElement.close();
				if (result.ok) {
					this.done.set({ key: 'people.done.deactivated', params: { name } });
					this.focusRolesButton(id);
				} else this.showProblem(result.error);
			}
		});
	}

	protected async reactivate(person: Person): Promise<void> {
		await this.run(async () => {
			const result = await this.api.reactivate(person.id);
			if (result.ok) this.showLink(person.name, result.value);
			else this.showProblem(result.error);
		});
	}

	protected askAnonymize(person: Person): void {
		this.dialogProblemCode.set(null);
		this.toAnonymize.set(person);
	}

	protected async anonymize(person: Person, reason: string): Promise<void> {
		await this.run(async () => {
			const result = await this.api.anonymize(person.id, reason);
			if (!result.ok) {
				this.dialogFailed(result.error);
				return;
			}
			this.toAnonymize.set(null);
			this.done.set({ key: 'people.anonymize.done' });
			// The row of the person goes away, and the button with it.
			afterNextRender(
				() => {
					this.statusRegion().nativeElement.focus();
				},
				{ injector: this.injector },
			);
		});
	}

	/**
	 * Puts the focus on the roles button of a row. The button the person used may be gone (a dialog
	 * that was removed, an action that no longer applies), and the roles button is always there.
	 *
	 * @param id - The id of the person.
	 */
	private focusRolesButton(id: string): void {
		afterNextRender(
			() => this.host.nativeElement.querySelector<HTMLElement>(`#roles-${id}`)?.focus(),
			{ injector: this.injector },
		);
	}

	private textOf(code: ApiErrorCode | null): string | null {
		return code === null ? null : peopleProblemText(code, this.translator);
	}

	private askConfirm(confirmation: Confirmation): void {
		this.confirmation.set(confirmation);
		// After the render, so a screen reader reads the text of this question.
		afterNextRender(
			() => {
				this.confirmDialog().nativeElement.showModal();
			},
			{ injector: this.injector },
		);
	}

	/**
	 * A refusal of a dialog with a form shows in the dialog, which stays open.
	 *
	 * @param code - The code of the refusal.
	 */
	private dialogFailed(code: ApiErrorCode): void {
		this.dialogProblemCode.set(code);
		this.reloadWhenStale(code);
	}

	/**
	 * The invitation worked: the dialog closes and the link shows.
	 *
	 * @param name - The name of the invited person.
	 * @param result - The link.
	 */
	private linkAfterDialog(name: string, result: InvitationLinkResponse): void {
		this.dialog.set(null);
		this.showLink(name, result);
	}

	private showLink(name: string, result: InvitationLinkResponse): void {
		this.link.set({ name, result });
		afterNextRender(() => this.linkPanel()?.focus(), { injector: this.injector });
	}

	private showProblem(code: ApiErrorCode): void {
		this.problemCode.set(code);
		this.reloadWhenStale(code);
		afterNextRender(() => this.pageAlert()?.focus(), { injector: this.injector });
	}

	/**
	 * The person's state is not what the list says: load the list again.
	 *
	 * @param code - The code of the refusal.
	 */
	private reloadWhenStale(code: ApiErrorCode): void {
		if (STALE_CODES.has(code)) this.api.people.reload();
	}

	/**
	 * Runs one change at a time and clears the messages of the one before. A link of an earlier change
	 * goes away: it is a secret and does not stay on screen longer than needed.
	 *
	 * @param action - The change.
	 */
	private async run(action: () => Promise<void>): Promise<void> {
		if (this.busy()) return;
		this.busy.set(true);
		this.problemCode.set(null);
		this.dialogProblemCode.set(null);
		this.link.set(null);
		this.done.set(null);
		try {
			await action();
		} finally {
			this.busy.set(false);
		}
	}
}
