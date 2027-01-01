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
	output,
	untracked,
	viewChildren,
} from '@angular/core';
import {
	type ApiErrorCode,
	type FieldType,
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
import { companiesOf, optionsOf, type ShownProvider, shownValue } from '#/tasks/field-display';
import { type Draft, FieldDraft, type FieldProblem } from '#/tasks/field-draft';
import {
	type FieldEntry,
	type FieldValue,
	inputText,
	isWritten,
	loadedValue,
	lostText,
	readDate,
	readTyped,
} from '#/tasks/field-input';
import { invalidText, reasonKey } from '#/tasks/field-problems';
import { type FieldOption, TaskFieldComponent } from '#/tasks/task-field';
import { TaskFieldProviderComponent } from '#/tasks/task-field-provider';
import { TaskRouteState } from '#/tasks/task-route-state';
import { TaskSaves } from '#/tasks/task-saves';
import { IconComponent } from '#/ui/icon';

/** What `findIndex` says. */
const NOT_FOUND = -1;

/** What is still known of a field once it is gone. */
interface Known {
	readonly id: string;
	readonly name: string;
	readonly type: FieldType;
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

	/** The field with the focus is gone, and nothing here can take it. */
	public readonly unfocused = output();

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
	private readonly offered = computed(() => ({
		people: this.people(),
		providers: this.loadedNames()?.providers ?? [],
	}));
	protected readonly namesFailed = computed(() => this.names.error() !== undefined);

	protected readonly rows = computed(() => this.task().fields.map((field) => this.row(field)));
	protected readonly values = computed(() =>
		this.task().fields.map((field) => {
			const { mark, provider, text } = shownValue(field, this.translator, this.i18n.locale());
			return { id: field.id, mark, name: field.name, provider: this.reachable(provider), text };
		}),
	);

	/** What could not be saved and has no control any more, because the field or the rights are gone. */
	protected readonly lost = computed(() =>
		[...this.known().values()].flatMap((field) => {
			if (this.editable() && this.present().has(field.id)) return [];
			const draft = this.drafts.get(field.id);
			const kept = draft?.kept() ?? null;
			const problem = draft?.problem() ?? null;
			if (kept === null && problem === null) return [];
			const reason = this.present().has(field.id)
				? (this.problemText(field) ?? this.lockedText())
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
			});
		});
		effect(() => {
			this.task();
			this.editable();
			untracked(() => {
				this.keepFocus();
			});
		});
		effect(() => {
			const reachable = this.editable() ? this.present() : new Set<string>();
			untracked(() => {
				this.dropHalfDates(reachable);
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
		for (const field of this.task().fields) {
			const control = this.control(field.id);
			if (control instanceof HTMLInputElement && this.canSave(field))
				this.readAgain(field, control);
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

	protected leave(field: TaskField, control: HTMLInputElement): void {
		if (!this.canSave(field)) return;
		this.readAgain(field, control);
		this.save(field);
	}

	/**
	 * What was typed can mean something else once the typing is over. The browser does not tell of
	 * every part of a date that is typed or emptied: only the control knows whether it is complete. An
	 * unclear number can be clear in the language the person has changed to.
	 *
	 * @param field - A field of the loaded task.
	 * @param control - Its control.
	 */
	private readAgain(field: TaskField, control: HTMLInputElement): void {
		const kept = this.draft(field).kept()?.value;
		const before = kept === undefined ? this.valueOf(field) : kept.value;
		let entry = kept;
		if (field.type === 'date') entry = readDate(control, this.textOf(field));
		else if (isWritten(field.type) && kept !== undefined && before === undefined) {
			entry = readTyped(field.type, kept.text, this.i18n.locale());
		}
		if (entry !== undefined && entry.value !== before) this.draft(field).edit(entry);
	}

	/**
	 * Parts of a date are only in its control. Kept without it, they would stand for the date that was
	 * there before, and a new control would show and send that one.
	 *
	 * @param reachable - The ids of the fields that have a control.
	 */
	private dropHalfDates(reachable: ReadonlySet<string>): void {
		for (const { id, type } of this.known().values()) {
			const draft = this.drafts.get(id);
			const kept = draft?.kept() ?? null;
			const isHalf = type === 'date' && kept !== null && kept.value.value === undefined;
			if (isHalf && !reachable.has(id)) draft?.drop();
		}
	}

	/**
	 * A browser fires `blur` also for a control that is taken away with the focus, because its field or
	 * the right to write is gone. What was typed stays then, and is told.
	 *
	 * @param field - A field that had a control.
	 * @returns Whether its value may go to the server.
	 */
	private canSave(field: Known): boolean {
		if (this.saves.removed || this.state.deleting() === this.task().id) return false;
		return this.saves.isSameAccount() && this.editable() && this.present().has(field.id);
	}

	protected choose(field: TaskField, id: string | null): void {
		this.draft(field).edit(untyped(id));
		this.save(field);
	}

	private save(field: TaskField): void {
		if (!this.canSave(field)) return;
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
		// Only the field is gone: the task was loaded without it.
		const taskVisible = !this.present().has(field.id) && !this.state.missing();
		this.saves.report({
			...reason,
			field: field.name,
			name: this.task().name,
			taskVisible,
			text,
		});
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
	 * A field with the focus may get another place, which the browser does by taking it out first: the
	 * focus comes back. Or the field, or the right to write, is gone: the focus goes to the message
	 * about it, else to the next field, the one before, or out of here. Call it before the page shows
	 * the change.
	 */
	private keepFocus(): void {
		const focused = document.activeElement;
		if (!(focused instanceof HTMLElement)) return;
		const order = [...this.known().keys()];
		const index = order.findIndex(
			(known) => this.control(known)?.closest('app-task-field')?.contains(focused) === true,
		);
		if (index === NOT_FOUND) return;
		const before = order.slice(0, index);
		before.reverse();
		const others = [...order.slice(index), ...before];
		afterNextRender(
			() => {
				if (document.activeElement !== document.body) return;
				if (focused.isConnected) {
					focused.focus();
					return;
				}
				const alert = this.lost().findIndex(({ id }) => id === order[index]);
				const next = others.map((id) => this.control(id)).find((control) => control !== null);
				if (alert !== NOT_FOUND) this.alerts().at(alert)?.focus();
				else if (next) next.focus();
				else this.unfocused.emit();
			},
			{ injector: this.injector },
		);
	}

	private control(id: string): HTMLElement | null {
		return this.host.nativeElement.querySelector<HTMLElement>(`#task-field-${id}`);
	}

	private draft({ id, type }: Known): FieldDraft<FieldEntry> {
		let draft = this.drafts.get(id);
		if (draft === undefined) {
			// What is chosen from a list goes back to what the server has.
			draft = new FieldDraft(sameValue, { keepsRefused: isWritten(type) || type === 'date' });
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
		const options = optionsOf(field, this.offered(), this.translator);
		const value = options === null ? null : this.valueOf(field);
		const chosen = typeof value === 'string' ? value : null;
		return {
			chosen,
			field,
			options,
			problem: this.problemText(field),
			provider: this.reachable(
				companiesOf(field, this.offered()).find(({ id }) => id === chosen) ?? null,
			),
			text: options === null ? this.textOf(field) : '',
		};
	}

	/**
	 * @param provider - The company of a field, if there is one.
	 * @returns It, for a person who may see how to reach it.
	 */
	private reachable(provider: ShownProvider | null): ShownProvider | null {
		return this.session.can('providers.manage') ? provider : null;
	}

	private lockedText(): string {
		return projectsProblemText(
			this.task().archived ? 'project_archived' : 'forbidden',
			this.translator,
		);
	}

	/**
	 * @param field - A field.
	 * @returns What went wrong, in words for the field.
	 */
	private problemText(field: Known): string | null {
		const draft = this.draft(field);
		const code = draft.problem();
		if (code === null) return null;
		if (code === 'invalid') {
			const text = draft.kept()?.value.text ?? '';
			return invalidText(field.type, text, this.translator, this.i18n.locale());
		}
		const key = reasonKey(field.type, code);
		return key === undefined
			? projectsProblemText(code, this.translator)
			: this.i18n.translate(key);
	}
}
