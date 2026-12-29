/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	effect,
	ElementRef,
	inject,
	Injector,
	input,
	linkedSignal,
	signal,
	untracked,
} from '@angular/core';
import {
	type AccessLevel,
	ACCESS_LEVELS,
	accessLevelLabelKey,
	accessLevelSchema,
	type ApiErrorCode,
	type PersonRef,
	type ProjectDetail,
	type RightsResponse,
	type Role,
	roleLabelKey,
	ROLES,
	type SetRightsRequest,
} from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { ProblemAlertComponent } from '#/auth/problem-alert';
import { InfoHint } from '#/help/info-hint';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { ConfirmDialogComponent } from '#/projects/confirm-dialog';
import { ProjectsApi } from '#/projects/projects-api';
import { projectsProblemText } from '#/projects/projects-problem-text';
import { type Draft, FieldDraft } from '#/tasks/field-draft';
import { IconComponent } from '#/ui/icon';

/** A level or no access. */
type Level = AccessLevel | null;

/** The last row of a list. */
const LAST = -1;

/** The roles whose level can be changed: the admin level is fixed. */
const CHANGEABLE: readonly Role[] = ROLES.filter((role) => role !== 'admin');

/** A change on its way. */
interface Sent {
	readonly draft: FieldDraft<Level>;
	readonly sent: Draft<Level>;
}

/** An exception as shown. */
interface Exception {
	readonly person: PersonRef;
	readonly level: AccessLevel;
}

function levelDraft(): FieldDraft<Level> {
	return new FieldDraft<Level>((first, second) => first === second);
}

/**
 * @param value - The value of a select; empty for no access.
 * @returns The level.
 */
function levelOf(value: string): Level {
	const parsed = accessLevelSchema.safeParse(value);
	return parsed.success ? parsed.data : null;
}

/**
 * @param rights - The loaded rights.
 * @param id - A person.
 * @returns The level of their exception, or `null` for none.
 */
function exceptionOf(rights: RightsResponse, id: string): Level {
	return rights.people.find((entry) => entry.person.id === id)?.level ?? null;
}

/**
 * The rights of a project per role and per person. Changes are kept until they are saved all at once;
 * each one lies over the loaded rights, so a change from elsewhere to another row stays. A refusal
 * keeps them.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [InfoHint, ConfirmDialogComponent, IconComponent, ProblemAlertComponent, TPipe],
	selector: 'app-rights-settings',
	styleUrl: './project-settings.css',
	templateUrl: './rights-settings.html',
})
export class RightsSettingsComponent {
	private readonly api = inject(ProjectsApi);
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private destroyed = false;
	/** The load before a save is on its way: the rows on screen may still be replaced. */
	private refreshing = false;
	public readonly project = input.required<ProjectDetail>();

	private readonly projectId = computed(() => this.project().id);
	private readonly rightsResource = this.api.rights(this.projectId);
	private readonly candidatesResource = this.api.candidates(this.projectId);

	/** The last loaded rights; they stay through a failed load. */
	protected readonly rights = linkedSignal<RightsResponse | undefined, RightsResponse | undefined>({
		computation: (value, previous) => value ?? previous?.value,
		source: () => (this.rightsResource.hasValue() ? this.rightsResource.value() : undefined),
	});
	private readonly candidates = linkedSignal<
		readonly PersonRef[] | undefined,
		readonly PersonRef[]
	>({
		computation: (value, previous) => value ?? previous?.value ?? [],
		source: () =>
			this.candidatesResource.hasValue() ? this.candidatesResource.value().people : undefined,
	});
	protected readonly rightsFailed = computed(() => this.rightsResource.error() !== undefined);
	protected readonly peopleFailed = computed(() => this.candidatesResource.error() !== undefined);

	protected readonly roles = CHANGEABLE.map((role) => ({ labelKey: roleLabelKey(role), role }));
	protected readonly levels = ACCESS_LEVELS.map((level) => ({
		labelKey: accessLevelLabelKey(level),
		level,
	}));
	private readonly roleDrafts = new Map<Role, FieldDraft<Level>>(
		CHANGEABLE.map((role) => [role, levelDraft()]),
	);
	/** The persons whose exception was touched here. */
	private readonly personDrafts = signal<
		ReadonlyMap<string, { readonly person: PersonRef; readonly draft: FieldDraft<Level> }>
	>(new Map());

	protected readonly exceptions = computed((): readonly Exception[] => {
		const rights = this.rights();
		if (rights === undefined) return [];
		const touched = this.personDrafts();
		const stored = rights.people.map(({ level, person }) => {
			const draft = touched.get(person.id)?.draft;
			return { level: draft === undefined ? level : draft.shown(level), person };
		});
		const added = [...touched.values()]
			.filter(({ person }) => rights.people.every((entry) => entry.person.id !== person.id))
			.map(({ draft, person }) => ({ level: draft.shown(null), person }));
		return [...stored, ...added].filter((entry): entry is Exception => entry.level !== null);
	});
	protected readonly addable = computed(() => {
		const listed = new Set(this.exceptions().map(({ person }) => person.id));
		return this.candidates().filter(({ id }) => !listed.has(id));
	});

	private readonly picked = signal('');
	protected readonly chosen = computed(() =>
		this.addable().some(({ id }) => id === this.picked()) ? this.picked() : '',
	);
	protected readonly chosenLevel = signal<AccessLevel>('read');
	protected readonly pickMissing = signal(false);

	protected readonly saving = signal(false);
	protected readonly problem = signal<string | null>(null);
	protected readonly status = signal<'none' | 'saved' | null>(null);
	/** The names of those a save would take rights from, while the question is open. */
	protected readonly losing = signal<string | null>(null);

	public constructor() {
		inject(DestroyRef).onDestroy(() => {
			this.destroyed = true;
		});
		effect(() => {
			const rights = this.rights();
			if (rights === undefined) return;
			untracked(() => {
				for (const [role, draft] of this.roleDrafts) draft.loaded(rights.roles[role] ?? null);
				for (const [id, { draft }] of this.personDrafts()) draft.loaded(exceptionOf(rights, id));
			});
		});
	}

	protected roleLevel(role: Role): Level {
		const server = this.rights()?.roles[role] ?? null;
		const draft = this.roleDrafts.get(role);
		// `null` is a chosen value (no access), not a missing one.
		return draft === undefined ? server : draft.shown(server);
	}

	protected nameOf(person: PersonRef): string {
		return person.name ?? this.i18n.translate('audit.deletedPerson');
	}

	/**
	 * @param person - Someone with an exception on screen.
	 * @returns Whether they can no longer be chosen.
	 */
	protected inactive(person: PersonRef): boolean {
		const candidates = this.candidates();
		// Without a loaded list only what the rights say counts.
		const listed = candidates.length === 0 || candidates.some(({ id }) => id === person.id);
		return !person.active || !listed;
	}

	protected setRole(role: Role, event: Event): void {
		const draft = this.roleDrafts.get(role);
		if (event.target instanceof HTMLSelectElement && draft !== undefined) {
			this.change(draft, levelOf(event.target.value), this.rights()?.roles[role] ?? null);
		}
	}

	protected setException(person: PersonRef, event: Event): void {
		if (event.target instanceof HTMLSelectElement)
			this.editPerson(person, levelOf(event.target.value));
	}

	protected removeException(person: PersonRef, index: number): void {
		if (this.project().archived) return;
		this.editPerson(person, null);
		const rows = this.exceptions();
		const next = rows.at(index) ?? rows.at(LAST);
		this.focus(next === undefined ? 'exception-pick' : `exception-remove-${next.person.id}`);
	}

	protected pick(event: Event): void {
		if (event.target instanceof HTMLSelectElement) this.picked.set(event.target.value);
		this.pickMissing.set(false);
	}

	protected pickLevel(event: Event): void {
		if (event.target instanceof HTMLSelectElement) {
			this.chosenLevel.set(levelOf(event.target.value) ?? 'read');
		}
	}

	protected addException(): void {
		if (this.project().archived) return;
		const person = this.addable().find(({ id }) => id === this.chosen());
		this.pickMissing.set(person === undefined);
		if (person === undefined) {
			this.focus('exception-pick');
			return;
		}
		this.editPerson(person, this.chosenLevel());
		this.picked.set('');
		this.chosenLevel.set('read');
	}

	protected async save(event: Event): Promise<void> {
		event.preventDefault();
		await this.submit('');
	}

	/**
	 * Loads the rights afresh and lays the changes over them: the save replaces every row, so an old
	 * load would undo what was changed elsewhere. Without that load nothing is sent.
	 *
	 * @param confirmed - The names the person agreed to take rights from; empty before any question.
	 */
	protected async submit(confirmed: string): Promise<void> {
		if (this.rights() === undefined || this.saving() || this.project().archived) return;
		this.saving.set(true);
		this.problem.set(null);
		this.status.set(null);
		const rights = await this.refresh();
		if (rights !== null) await this.send(rights, confirmed);
		this.saving.set(false);
	}

	/** @returns The rights as they are now, shown from here on; `null` if there is nothing to build on. */
	private async refresh(): Promise<RightsResponse | null> {
		this.refreshing = true;
		const result = await this.api.loadRights(this.projectId());
		this.refreshing = false;
		// The page may be gone meanwhile, or belong to another account: then nothing more happens.
		if (this.destroyed) return null;
		if (!result.ok) {
			this.refused(result.error);
			return null;
		}
		for (const draft of this.drafts()) draft.outdate();
		this.rights.set(result.value);
		return result.value;
	}

	/**
	 * Sends every role and every exception: the server takes a left out one as no access. It asks
	 * first if that takes more away than the person has agreed to.
	 *
	 * @param rights - The rights as they are now.
	 * @param confirmed - The names the person agreed to take rights from.
	 */
	private async send(rights: RightsResponse, confirmed: string): Promise<void> {
		const losing = this.takenFrom(rights).join(', ');
		if (losing !== '' && losing !== confirmed) {
			this.losing.set(losing);
			return;
		}
		const sends = this.take(rights);
		if (sends.length === 0) {
			this.status.set('none');
			return;
		}
		const result = await this.api.setRights(this.projectId(), this.request());
		this.settle(sends, result);
	}

	private drafts(): FieldDraft<Level>[] {
		const people = [...this.personDrafts().values()].map((entry) => entry.draft);
		return [...this.roleDrafts.values(), ...people];
	}

	/**
	 * @param sends - The changes that were on their way.
	 * @param result - The answer to them.
	 */
	private settle(sends: readonly Sent[], result: ApiResult): void {
		for (const { draft, sent } of sends) {
			if (result.ok) draft.succeeded(sent);
			else draft.refused(sent, result.error);
		}
		if (result.ok) this.status.set('saved');
		else this.refused(result.error);
	}

	/** @returns The rights as shown. */
	private request(): SetRightsRequest {
		return {
			people: this.exceptions().map(({ level, person }) => ({ id: person.id, level })),
			roles: {
				...Object.fromEntries(CHANGEABLE.map((role) => [role, this.roleLevel(role)])),
				admin: 'manage',
			},
		};
	}

	private refused(code: ApiErrorCode): void {
		this.problem.set(
			code === 'invalid_request'
				? this.i18n.translate('projects.settings.notEligible')
				: projectsProblemText(code, (key, params) => this.i18n.translate(key, params)),
		);
		this.api.reload();
	}

	protected retry(): void {
		this.api.reload();
	}

	private editPerson(person: PersonRef, level: Level): void {
		const touched = this.personDrafts();
		const draft = touched.get(person.id)?.draft ?? levelDraft();
		if (!touched.has(person.id)) {
			this.personDrafts.set(new Map([...touched, [person.id, { draft, person }]]));
		}
		const rights = this.rights();
		this.change(draft, level, rights === undefined ? null : exceptionOf(rights, person.id));
	}

	/**
	 * @param draft - The row.
	 * @param level - What was chosen.
	 * @param server - The loaded level.
	 */
	private change(draft: FieldDraft<Level>, level: Level, server: Level): void {
		// While the rights load, the loaded level says nothing: every choice counts.
		if (this.refreshing) draft.edit(level);
		else draft.choose(level, server);
		this.status.set(null);
	}

	/**
	 * @param rights - The loaded rights.
	 * @returns The names of the roles that lose all access and of the persons who lose their exception.
	 */
	private takenFrom(rights: RightsResponse): string[] {
		const roles = this.roles
			.filter(({ role }) => (rights.roles[role] ?? null) !== null && this.roleLevel(role) === null)
			.map(({ labelKey }) => this.i18n.translate(labelKey));
		const kept = new Set(this.exceptions().map(({ person }) => person.id));
		const people = rights.people
			.filter(({ person }) => !kept.has(person.id))
			.map(({ person }) => this.nameOf(person));
		return [...roles, ...people];
	}

	/**
	 * @param rights - The loaded rights.
	 * @returns Every change that has to go to the server, marked as on its way.
	 */
	private take(rights: RightsResponse): Sent[] {
		const changes = [
			...[...this.roleDrafts].map(([role, draft]) => ({
				draft,
				server: rights.roles[role] ?? null,
			})),
			...[...this.personDrafts()].map(([id, { draft }]) => ({
				draft,
				server: exceptionOf(rights, id),
			})),
		];
		return changes.flatMap(({ draft, server }) => {
			const sent = draft.take(server);
			return sent === null ? [] : [{ draft, sent }];
		});
	}

	private focus(id: string): void {
		afterNextRender(
			() => {
				this.host.nativeElement.querySelector<HTMLElement>(`#${id}`)?.focus();
			},
			{ injector: this.injector },
		);
	}
}
