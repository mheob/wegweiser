/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM and shared types are mutable */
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
	untracked,
	viewChildren,
} from '@angular/core';
import {
	type ApiErrorCode,
	type FieldType,
	formatCents,
	type MessageKey,
	type PersonRef,
	type SetFieldValueRequest,
	setFieldValueSchema,
	type TaskDetail,
	type TaskField,
	type Translator,
} from '@wegweiser/shared';

import { lastLoaded } from '#/api/last-loaded';
import { ProblemAlertComponent } from '#/auth/problem-alert';
import { SessionStore } from '#/auth/session-store';
import { FieldsApi } from '#/fields/fields-api';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { ProjectsApi } from '#/projects/projects-api';
import { projectsProblemText } from '#/projects/projects-problem-text';
import { formatDue } from '#/tasks/due-date';
import { type Draft, FieldDraft, type FieldProblem } from '#/tasks/field-draft';
import {
	exampleOf,
	type FieldEntry,
	type FieldValue,
	inputText,
	isWritten,
	loadedValue,
	lostText,
	readDate,
	readTyped,
} from '#/tasks/field-input';
import { type FieldOption, TaskFieldComponent } from '#/tasks/task-field';
import { TaskFieldProviderComponent } from '#/tasks/task-field-provider';
import { TaskRouteState } from '#/tasks/task-route-state';
import { TaskSaves } from '#/tasks/task-saves';
import { IconComponent } from '#/ui/icon';

/** What is still known of a field once it is gone. */
interface Known {
	readonly id: string;
	readonly name: string;
	readonly type: FieldType;
}

/** A company that is shown with the ways to reach it. */
interface ShownProvider {
	readonly id: string;
	readonly company: string;
}

/** Why something is lost: the code, and the words where it does not say enough. */
interface Reason {
	readonly code: ApiErrorCode;
	readonly reason?: MessageKey;
}

const sameValue = (first: FieldEntry, second: FieldEntry): boolean => first.value === second.value;

/**
 * @param value - A value from a list, or from the server.
 * @returns It as an entry without a text: nobody typed it.
 */
const untyped = (value: FieldValue): FieldEntry => ({ text: '', value });

/**
 * @param type - The type of the field.
 * @param code - Why its save was refused.
 * @returns The words for this field, where the general ones do not fit.
 */
function reasonKey(type: FieldType, code: FieldProblem): MessageKey | undefined {
	if (code === 'not_found') {
		return type === 'choice' ? 'tasks.fields.optionGone' : 'tasks.fields.gone';
	}
	return code === 'not_assignable' && type === 'provider' ? 'tasks.fields.providerGone' : undefined;
}

/**
 * The fields of the project on an open task, each saved on its own through the `TaskSaves` of the
 * panel around. It stays while the rights and the fields change, so that what was typed is shown even
 * when its field is gone. When it goes away itself, it sends what was typed and tells what is lost.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		IconComponent,
		ProblemAlertComponent,
		TaskFieldComponent,
		TaskFieldProviderComponent,
		TPipe,
	],
	selector: 'app-task-fields',
	styleUrl: './task-fields.css',
	templateUrl: './task-fields.html',
})
export class TaskFieldsComponent {
	public readonly task = input.required<TaskDetail>();
	public readonly editable = input.required<boolean>();
	/** Who can be chosen in the project. */
	public readonly people = input<readonly PersonRef[]>([]);

	private readonly api = inject(FieldsApi);
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly projects = inject(ProjectsApi);
	private readonly saves = inject(TaskSaves);
	private readonly session = inject(SessionStore);
	private readonly state = inject(TaskRouteState);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);
	private readonly alerts = viewChildren(ProblemAlertComponent);
	private destroyed = false;

	private readonly drafts = new Map<string, FieldDraft<FieldEntry>>();
	/** Every field that was shown, as it was named last. */
	private readonly known = linkedSignal<readonly TaskField[], ReadonlyMap<string, Known>>({
		computation: (fields, previous) =>
			new Map([
				...(previous?.value ?? []),
				...fields.map(({ id, name, type }) => [id, { id, name, type }] as const),
			]),
		source: () => this.task().fields,
	});
	private readonly present = computed(() => new Set(this.task().fields.map(({ id }) => id)));
	/** What `unsavedName` leaves out: it was told before the last `flush`. */
	private told: ReadonlySet<string> = new Set();

	private readonly names = this.api.providerNames(
		computed(() => {
			const { fields, projectId } = this.task();
			return this.editable() && fields.some(({ type }) => type === 'provider') ? projectId : null;
		}),
	);
	private readonly loadedNames = lastLoaded(this.names, () => this.task().projectId);
	protected readonly namesFailed = computed(() => this.names.error() !== undefined);

	protected readonly rows = computed(() => this.task().fields.map((field) => this.row(field)));
	protected readonly values = computed(() => this.task().fields.map((field) => this.read(field)));

	/** What could not be saved and has no control any more, because the field or the rights are gone. */
	protected readonly lost = computed(() =>
		[...this.known().values()].flatMap((field) => {
			if (this.editable() && this.present().has(field.id)) return [];
			const draft = this.drafts.get(field.id);
			const kept = draft?.kept() ?? null;
			const problem = draft?.problem() ?? null;
			if (kept === null && problem === null) return [];
			const reason = this.present().has(field.id)
				? (this.problemText(field, problem) ?? this.lockedText())
				: this.i18n.translate('tasks.fields.gone');
			return [
				{
					id: field.id,
					text: this.i18n.translate('tasks.panel.unsaved', { field: field.name, reason }),
					typed: kept === null ? '' : lostText(field.type, kept.value, this.i18n.locale()),
				},
			];
		}),
	);

	public constructor() {
		effect(() => {
			const { fields } = this.task();
			untracked(() => {
				for (const field of fields) {
					this.drafts.get(field.id)?.loaded(untyped(loadedValue(field)));
				}
				this.moveFocus(fields);
			});
		});
		inject(DestroyRef).onDestroy(() => {
			this.destroyed = true;
			this.flush();
			if (!this.saves.removed) this.keepTyped();
		});
	}

	/** Sends what was typed and not left yet. */
	public flush(): void {
		this.told = new Set(this.settledFields());
		if (this.saves.removed || this.state.deleting() === this.task().id) return;
		if (!this.saves.isSameAccount() || !this.editable()) return;
		for (const field of this.task().fields) {
			if (this.drafts.get(field.id)?.unsent()) this.save(field);
		}
	}

	/**
	 * Ask once every save after `flush` has its answer.
	 *
	 * @returns The name of a field that shows, or was given, what the server does not have.
	 */
	public unsavedName(): string | null {
		const unsaved = [...this.known().values()].find(
			({ id }) => (this.drafts.get(id)?.problem() ?? null) !== null && !this.told.has(id),
		);
		return unsaved?.name ?? null;
	}

	protected type(field: TaskField, control: HTMLInputElement): void {
		if (field.type === 'date') {
			this.draft(field).edit(readDate(control, this.textOf(field)));
		} else if (isWritten(field.type)) {
			this.draft(field).edit(readTyped(field.type, control.value, this.i18n.locale()));
		}
	}

	protected choose(field: TaskField, id: string | null): void {
		this.draft(field).edit(untyped(id));
		this.save(field);
	}

	protected save(field: TaskField): void {
		const draft = this.draft(field);
		const kept = draft.kept();
		if (kept === null) return;
		const { value } = kept.value;
		const request = setFieldValueSchema.safeParse({ type: field.type, value });
		if (request.success) this.send(field, request.data);
		else draft.invalid();
	}

	private send(field: TaskField, request: SetFieldValueRequest): void {
		const sent = this.draft(field).take(untyped(loadedValue(field)));
		if (sent === null) return;
		const { id: taskId } = this.task();
		this.saves.queue(async () => {
			this.settle(field, sent, await this.api.setValue(taskId, field.id, request));
		});
	}

	private settle(
		field: Known,
		sent: Draft<FieldEntry>,
		result: Awaited<ReturnType<FieldsApi['setValue']>>,
	): void {
		if (result.ok) {
			this.draft(field).succeeded(sent);
			return;
		}
		this.draft(field).refused(sent, result.error);
		// What is shown is out of date, or the rights changed.
		this.projects.reload();
		// While it is there, it shows the refusal itself.
		if (this.destroyed) this.report(field, sent.value, this.refusal(field, result.error));
	}

	/** Typed text that is not saved goes on to the page around, so it is not gone with the panel. */
	private keepTyped(): void {
		// The person is deleting the task: what was never sent goes with it.
		const deleting = this.state.deleting() === this.task().id;
		for (const field of this.known().values()) {
			const draft = this.drafts.get(field.id);
			const entry = draft?.kept()?.value;
			const problem = draft?.problem() ?? null;
			// Of an incomplete date there is nothing to tell.
			const isEmpty = field.type === 'date' && entry?.value === undefined;
			if (entry !== undefined && !isEmpty && !(deleting && problem === null)) {
				this.report(field, entry, this.reasonOf(field, problem));
			}
		}
	}

	private reasonOf(field: Known, problem: FieldProblem | null): Reason {
		if (!this.present().has(field.id)) return { code: 'not_found', reason: 'tasks.fields.gone' };
		if (problem === 'invalid') {
			const isText = field.type === 'text';
			return {
				code: 'invalid_request',
				reason: isText ? 'providers.form.characterError' : 'tasks.fields.unclear',
			};
		}
		if (problem !== null) return this.refusal(field, problem);
		return { code: this.task().archived ? 'project_archived' : 'forbidden' };
	}

	private refusal(field: Known, code: ApiErrorCode): Reason {
		return { code, reason: reasonKey(field.type, code) };
	}

	private report(field: Known, entry: FieldEntry, reason: Reason): void {
		const text = lostText(field.type, entry, this.i18n.locale());
		this.saves.report({ ...reason, field: field.name, name: this.task().name, text });
	}

	/** @returns The fields whose loss was told already: nothing the person could still do there. */
	private settledFields(): string[] {
		return [...this.drafts].flatMap(([id, draft]) => {
			// A refused choice shows what the server has again.
			const reverted = draft.problem() !== null && draft.kept() === null;
			return reverted || !this.present().has(id) ? [id] : [];
		});
	}

	/**
	 * Someone deleted the field that has the focus: it goes to the message about it, else to the next
	 * field. Call it before the page shows the load.
	 *
	 * @param fields - The fields of the load.
	 */
	private moveFocus(fields: readonly TaskField[]): void {
		const focused = document.activeElement;
		if (focused === null || !this.host.nativeElement.contains(focused)) return;
		const order = [...this.known().keys()];
		const id = order.find((known) => focused.id === `task-field-${known}`);
		if (id === undefined || fields.some((field) => field.id === id)) return;
		const isLost = (this.drafts.get(id)?.kept() ?? null) !== null;
		const next = order.slice(order.indexOf(id)).find((other) => this.present().has(other));
		afterNextRender(
			() => {
				if (document.activeElement !== document.body) return;
				if (isLost) this.alerts().at(0)?.focus();
				else this.host.nativeElement.querySelector<HTMLElement>(`#task-field-${next}`)?.focus();
			},
			{ injector: this.injector },
		);
	}

	private draft({ id, type }: Known): FieldDraft<FieldEntry> {
		let draft = this.drafts.get(id);
		if (draft === undefined) {
			// Dates and choices go back to what the server has.
			draft = new FieldDraft(sameValue, { keepsRefused: isWritten(type) });
			this.drafts.set(id, draft);
		}
		return draft;
	}

	/**
	 * @param field - A field of the loaded task.
	 * @returns What its control says: what is typed as it was typed, any other value as the language
	 *   writes it.
	 */
	private textOf(field: TaskField): string {
		const draft = this.draft(field);
		const kept = draft.kept();
		return kept === null
			? inputText(field.type, this.valueOf(field), this.i18n.locale())
			: kept.value.text;
	}

	/**
	 * @param field - A field of the loaded task.
	 * @returns Its value with what was set here.
	 */
	private valueOf(field: TaskField): FieldValue {
		return this.draft(field).shown(untyped(loadedValue(field))).value ?? null;
	}

	private row(field: TaskField): {
		readonly chosen: string | null;
		readonly field: TaskField;
		readonly options: FieldOption[] | null;
		readonly problem: string | null;
		readonly provider: ShownProvider | null;
		readonly text: string;
	} {
		const options = this.optionsOf(field);
		const value = options === null ? null : this.valueOf(field);
		const chosen = typeof value === 'string' ? value : null;
		return {
			chosen,
			field,
			options,
			problem: this.problemText(field, this.draft(field).problem()),
			provider:
				field.type === 'provider'
					? this.reachable(this.companies(field).find(({ id }) => id === chosen))
					: null,
			text: options === null ? this.textOf(field) : '',
		};
	}

	private optionsOf(field: TaskField): FieldOption[] | null {
		if (field.type === 'choice') {
			return field.options.map(({ id, name }) => ({ id, text: name }));
		}
		if (field.type === 'person') {
			const { value } = field;
			const offered = this.people();
			const others = value === null || offered.some(({ id }) => id === value.id) ? [] : [value];
			return [...offered, ...others].map((person) => ({
				id: person.id,
				text: this.marked(this.personName(person), this.personMark(person)),
			}));
		}
		if (field.type !== 'provider') return null;
		return this.companies(field).map((provider) => ({
			id: provider.id,
			text: this.marked(provider.company, this.providerMark(provider)),
		}));
	}

	/**
	 * @param field - A provider field.
	 * @returns The companies that can be chosen, and the present one.
	 */
	private companies(
		field: Extract<TaskField, { type: 'provider' }>,
	): (ShownProvider & { readonly archived: boolean })[] {
		const { value } = field;
		const offered = (this.loadedNames()?.providers ?? []).map(({ company, id }) => ({
			archived: false,
			company,
			id,
		}));
		const others = value === null || offered.some(({ id }) => id === value.id) ? [] : [value];
		return [...offered, ...others];
	}

	private read(field: TaskField): {
		readonly id: string;
		readonly mark: string | null;
		readonly name: string;
		readonly provider: ShownProvider | null;
		readonly text: string | null;
	} {
		const { id, name } = field;
		const none = { id, mark: null, name, provider: null };
		if (field.value === null) return { ...none, text: null };
		if (field.type === 'person') {
			return { ...none, mark: this.personMark(field.value), text: this.personName(field.value) };
		}
		if (field.type === 'provider') {
			const { value } = field;
			return {
				...none,
				mark: this.providerMark(value),
				provider: this.reachable(value),
				text: value.company,
			};
		}
		return { ...none, text: this.plainText(field) };
	}

	private plainText(field: Exclude<TaskField, { type: 'person' | 'provider' }>): string | null {
		const { value } = field;
		if (value === null) return null;
		if (field.type === 'choice') return field.options.find(({ id }) => id === value)?.name ?? null;
		if (typeof value === 'number') return formatCents(value, this.i18n.locale());
		return field.type === 'date'
			? formatDue(value, this.i18n.locale())
			: inputText(field.type, value, this.i18n.locale());
	}

	/**
	 * @param provider - The company of a field, if there is one.
	 * @returns It, for a person who may see how to reach it.
	 */
	private reachable(provider: ShownProvider | undefined): ShownProvider | null {
		return provider !== undefined && this.session.can('providers.manage') ? provider : null;
	}

	private marked(name: string, mark: string | null): string {
		return mark === null ? name : this.i18n.translate('tasks.fields.marked', { mark, name });
	}

	private personMark({ active }: PersonRef): string | null {
		return active ? null : this.i18n.translate('tasks.person.inactive');
	}

	private providerMark({ archived }: { readonly archived: boolean }): string | null {
		return archived ? this.i18n.translate('providers.archived') : null;
	}

	private personName({ name }: PersonRef): string {
		return name ?? this.i18n.translate('audit.deletedPerson');
	}

	private lockedText(): string {
		return projectsProblemText(
			this.task().archived ? 'project_archived' : 'forbidden',
			this.translator,
		);
	}

	private problemText({ type }: Known, code: FieldProblem | null): string | null {
		if (code === null) return null;
		if (code !== 'invalid') {
			const key = reasonKey(type, code);
			return key === undefined
				? projectsProblemText(code, this.translator)
				: this.i18n.translate(key);
		}
		if (type === 'number' || type === 'amount') {
			const example = exampleOf(type, this.i18n.locale());
			return this.i18n.translate(`tasks.fields.${type}Error`, { example });
		}
		return this.i18n.translate(
			type === 'date' ? 'tasks.panel.dateError' : 'providers.form.characterError',
		);
	}
}
