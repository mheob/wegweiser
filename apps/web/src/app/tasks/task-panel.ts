/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM and router types are mutable */
/* oxlint-disable import/max-dependencies -- the panel puts the blocks of a task together */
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
	signal,
	untracked,
	viewChild,
	viewChildren,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type {
	AmountChange,
	ApiErrorCode,
	Assignee,
	MessageKey,
	PersonRef,
	Priority,
	RichText,
	TaskDetail,
	TaskEvent,
	Translator,
	UpdateTaskRequest,
} from '@wegweiser/shared';
import {
	ASSIGNEE_ROLES,
	formatBerlinDate,
	hasLevel,
	PRIORITIES,
	richTextToPlainText,
	roleLabelKey,
	sameRichText,
	updateTaskSchema,
} from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { lastLoaded } from '#/api/last-loaded';
import { ProblemAlertComponent } from '#/auth/problem-alert';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { personName } from '#/people/person-name';
import { ProjectsApi } from '#/projects/projects-api';
import { projectsProblemText } from '#/projects/projects-problem-text';
import { RichTextEditorComponent } from '#/rich-text/rich-text-editor';
import { RichTextViewComponent } from '#/rich-text/rich-text-view';
import { AttachmentUploads } from '#/tasks/attachment-uploads';
import { CommentDrafts } from '#/tasks/comment-drafts';
import { formatDue, isUnfinished } from '#/tasks/due-date';
import { DuplicateDialogComponent } from '#/tasks/duplicate-dialog';
import { type Draft, FieldDraft } from '#/tasks/field-draft';
import { type PickerChange, type PickerOption, PersonPickerComponent } from '#/tasks/person-picker';
import { TaskAttachments } from '#/tasks/task-attachments';
import { TaskComments } from '#/tasks/task-comments';
import { TaskFieldsComponent } from '#/tasks/task-fields';
import { amountChangeText, historyEntries } from '#/tasks/task-history';
import { TaskRouteState } from '#/tasks/task-route-state';
import { TaskSaves } from '#/tasks/task-saves';
import { TaskSubtasksComponent } from '#/tasks/task-subtasks';
import { TasksApi } from '#/tasks/tasks-api';
import { IconComponent } from '#/ui/icon';

type FieldName = 'description' | 'done' | 'due' | 'involved' | 'name' | 'priority' | 'responsible';

const LABELS = {
	description: 'tasks.panel.description',
	done: 'tasks.panel.done',
	due: 'tasks.column.due',
	involved: 'tasks.panel.involved',
	name: 'tasks.panel.name',
	priority: 'tasks.column.priority',
	responsible: 'tasks.column.responsible',
} as const satisfies Record<FieldName, MessageKey>;

/** Every field, in the order the panel shows them. */
const FIELDS: readonly FieldName[] = [
	'done',
	'name',
	'due',
	'priority',
	'responsible',
	'involved',
	'description',
];

/** The text for what a field refused before sending. */
const INVALID: Readonly<Partial<Record<FieldName, MessageKey>>> = {
	description: 'tasks.panel.textTooLong',
	due: 'tasks.panel.dateError',
	name: 'tasks.list.nameError',
};

const sameText = (first: string, second: string): boolean => first === second;
const sameSet = (first: readonly string[], second: readonly string[]): boolean =>
	first.length === second.length && first.every((value) => second.includes(value));

/**
 * @param entry - A person or role on a task.
 * @returns It as one string, `person:<id>` or `role:<role>`.
 */
const keyOf = (entry: TaskDetail['responsible'][number]): string =>
	entry.kind === 'role' ? `role:${entry.role}` : `person:${entry.person.id}`;

/**
 * @param keys - Keys of `keyOf`.
 * @returns The list as the API takes it.
 */
function assigneesOf(keys: readonly string[]): Assignee[] {
	return keys.map((key) => {
		const role = ASSIGNEE_ROLES.find((candidate) => key === `role:${candidate}`);
		return role === undefined
			? { id: key.slice('person:'.length), kind: 'person' }
			: { kind: 'role', role };
	});
}

/** What `findIndex` says. */
const NOT_FOUND = -1;

/** What a lost change says beside its field and reason. */
interface Said {
	readonly name?: string;
	readonly reason?: MessageKey;
	readonly text?: string;
}

/** The fields a person types in. */
const TYPED = ['name', 'description', 'due'] as const;
type TypedField = (typeof TYPED)[number];

/**
 * @param field - A field of the panel.
 * @returns Whether a person types in it, so that a refused value stays.
 */
const isTyped = (field: FieldName): field is TypedField =>
	field === 'name' || field === 'description' || field === 'due';

/** As in `task-route.css` and `bundle.css`. */
const NARROW = '(max-width: 960px)';

/**
 * One task with its fields, files, sub-tasks, comments and history. Every field saves on its own when it is left or
 * changed; the saves go one after the other. It is made anew for each task, so what was typed can
 * only go to the task it was typed in.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { '(keydown.escape)': 'escape($event)' },
	imports: [
		DuplicateDialogComponent,
		IconComponent,
		PersonPickerComponent,
		ProblemAlertComponent,
		// Used only inside `@defer`, so the editor is a chunk of its own.
		RichTextEditorComponent,
		RichTextViewComponent,
		RouterLink,
		TaskAttachments,
		TaskComments,
		TaskFieldsComponent,
		TaskSubtasksComponent,
		TPipe,
	],
	providers: [TaskSaves],
	selector: 'app-task-panel',
	styleUrl: './task-panel.css',
	templateUrl: './task-panel.html',
})
export class TaskPanelComponent {
	public readonly task = input.required<TaskDetail>();

	private readonly api = inject(TasksApi);
	private readonly drafts = inject(CommentDrafts);
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly projects = inject(ProjectsApi);
	private readonly router = inject(Router);
	protected readonly state = inject(TaskRouteState);
	private readonly saves = inject(TaskSaves);
	private readonly uploads = inject(AttachmentUploads);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);
	private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');
	private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
	private readonly customFields = viewChild.required(TaskFieldsComponent);
	/** The messages of `unsaved`. */
	private readonly lost = viewChildren('lost', { read: ProblemAlertComponent });
	private destroyed = false;
	/** The date field, from a keystroke in it until its value is taken. */
	private dueControl: HTMLInputElement | null = null;
	/** Below 960 px the list is hidden, and the task is the page. */
	protected readonly narrow = signal(false);

	protected readonly fields = {
		description: new FieldDraft<RichText | null>(sameRichText),
		done: new FieldDraft<boolean>((first, second) => first === second, { keepsRefused: false }),
		due: new FieldDraft<string>(sameText),
		involved: new FieldDraft<readonly string[]>(sameSet, { keepsRefused: false }),
		name: new FieldDraft<string>(sameText),
		priority: new FieldDraft<Priority>((first, second) => first === second, {
			keepsRefused: false,
		}),
		responsible: new FieldDraft<readonly string[]>(sameSet, { keepsRefused: false }),
	};
	protected readonly people;
	/** Who can be chosen, also through a failed load. */
	protected readonly offered;
	protected readonly priorities = PRIORITIES.map((value) => ({
		key: `tasks.priority.${value}` as const,
		value,
	}));
	protected readonly deleteProblem = signal<string | null>(null);

	/** Whether the dialog that asks where the copy goes is open. */
	protected readonly askingWhere = signal(false);
	protected readonly duplicating = signal(false);
	protected readonly duplicateProblem = signal<string | null>(null);
	/** The project of the task, loaded only while the dialog needs its sections. */
	private readonly project;
	protected readonly sections = computed(() =>
		this.project.hasValue() ? this.project.value().sections : null,
	);
	protected readonly sectionsProblem = computed(() =>
		this.project.error() === undefined
			? null
			: this.i18n.translate('tasks.duplicate.sectionsError'),
	);

	protected readonly canWrite = computed(
		() => !this.task().archived && hasLevel(this.task().level, 'write'),
	);
	protected readonly canDelete = computed(
		() => !this.task().archived && hasLevel(this.task().level, 'delete'),
	);

	protected readonly done = computed(() =>
		this.fields.done.shown(this.task().completedAt !== null),
	);
	protected readonly name = computed(() => this.fields.name.shown(this.task().name));
	protected readonly due = computed(() => this.fields.due.shown(this.task().due ?? ''));
	protected readonly priority = computed(() => this.fields.priority.shown(this.task().priority));
	protected readonly description = computed(() =>
		this.fields.description.shown(this.task().description),
	);
	/** Headings of the description go below the panel's "Beschreibung". */
	protected readonly headingOffset = computed(() => (this.narrow() ? 2 : 3));
	protected readonly priorityKey = computed(
		() => `tasks.priority.${this.task().priority}` as const,
	);
	protected readonly dueText = computed(() => this.date(this.task().due));

	protected readonly responsibleOptions = computed<PickerOption[]>(() => {
		const chosen = this.fields.responsible.shown(this.task().responsible.map(keyOf));
		const roles = ASSIGNEE_ROLES.map((role) => ({
			checked: chosen.includes(`role:${role}`),
			id: role,
			inactive: false,
			kind: 'role' as const,
			name: this.i18n.translate(roleLabelKey(role)),
		}));
		const present = this.task().responsible.flatMap((entry) =>
			entry.kind === 'person' ? [entry.person] : [],
		);
		return [...this.personOptions(present, (id) => chosen.includes(`person:${id}`)), ...roles];
	});
	protected readonly involvedOptions = computed<PickerOption[]>(() => {
		const { involved } = this.task();
		const chosen = this.fields.involved.shown(involved.map(({ id }) => id));
		return this.personOptions(involved, (id) => chosen.includes(id));
	});

	protected readonly readPeople = computed(() => ({
		involved: this.task().involved.map((person) => ({
			inactive: !person.active,
			name: personName(person, this.translator),
		})),
		responsible: this.task().responsible.map((entry) =>
			entry.kind === 'role'
				? { inactive: false, name: this.i18n.translate(roleLabelKey(entry.role)) }
				: { inactive: !entry.person.active, name: personName(entry.person, this.translator) },
		),
	}));

	protected readonly history = computed(() =>
		historyEntries(this.task()).map((entry) => ({
			key: entry.key,
			text: 'event' in entry ? this.eventText(entry.event) : this.amountText(entry.amount),
		})),
	);

	/** What could not be saved, for when the fields are gone because the rights are. */
	protected readonly unsaved = computed(() =>
		FIELDS.flatMap((field) => {
			const typed = isTyped(field);
			// Typed and never sent: the rights, or the archive, took the field away.
			const left = typed && !this.canWrite() && this.fields[field].unsent() !== null;
			const reason =
				this.problemText(field) ??
				(left
					? projectsProblemText(
							this.task().archived ? 'project_archived' : 'forbidden',
							this.translator,
						)
					: null);
			if (reason === null) return [];
			return [
				{
					field,
					text: this.i18n.translate('tasks.panel.unsaved', {
						field: this.i18n.translate(LABELS[field]),
						reason,
					}),
					typed: isTyped(field) ? this.typedText(field, this.typedValue(field)) : '',
				},
			];
		}),
	);

	public constructor() {
		const writableProject = computed(() => (this.canWrite() ? this.task().projectId : null));
		this.people = this.api.people(writableProject);
		const loaded = lastLoaded(this.people, () => this.task().projectId);
		this.offered = computed(() => loaded()?.people ?? []);
		this.project = this.projects.project(
			computed(() => (this.askingWhere() ? this.task().projectId : '')),
		);
		effect(() => {
			const task = this.task();
			untracked(() => {
				this.see(task);
			});
		});
		effect(() => {
			if (this.canWrite()) return;
			untracked(() => {
				this.keepFocus();
			});
		});
		afterNextRender(() => {
			// Only where the person is not in another field: a load must not take the focus.
			const focused = document.activeElement;
			const opener = ['task-link-', 'task-found-'].some(
				(prefix) => focused?.id.startsWith(prefix) === true,
			);
			if (focused === document.body || opener) {
				this.focusTitle();
			}
		});
		const destroyRef = inject(DestroyRef);
		this.watchWidth(destroyRef);
		destroyRef.onDestroy(() => {
			this.destroyed = true;
			this.flush();
			this.keepRefused();
		});
	}

	protected focusTitle(): void {
		this.title().nativeElement.focus();
	}

	/**
	 * The right to write is gone, and the control with the focus goes with it: the focus goes to the
	 * message about its field, or to the title. The fields of the project do that on their own. Call it
	 * before the page shows the change.
	 */
	private keepFocus(): void {
		const focused = document.activeElement;
		if (focused === null || !this.host.nativeElement.contains(focused)) return;
		if (focused.closest('app-task-fields') !== null) return;
		const field = FIELDS.find((name) => focused.closest(`#task-${name}`) !== null);
		afterNextRender(
			() => {
				if (document.activeElement !== document.body) return;
				const index = this.unsaved().findIndex((entry) => entry.field === field);
				if (index === NOT_FOUND) this.focusTitle();
				else this.lost().at(index)?.focus();
			},
			{ injector: this.injector },
		);
	}

	protected problemText(field: FieldName): string | null {
		const code = this.fields[field].problem();
		if (code === null) return null;
		if (code !== 'invalid') return projectsProblemText(code, this.translator);
		return this.i18n.translate(INVALID[field] ?? 'projects.problem.other');
	}

	protected typeName(control: EventTarget | null): void {
		if (control instanceof HTMLInputElement) this.fields.name.edit(control.value);
	}

	protected saveName(): void {
		const field = this.fields.name;
		const typed = field.unsent();
		// A name the server would trim is shown as it will be.
		if (typed !== null && typed.value.trim() !== '') field.edit(typed.value.trim());
		this.save('name', field, this.task().name, (name) => ({ name }));
	}

	protected saveDescription(): void {
		this.save('description', this.fields.description, this.task().description, (description) => ({
			description,
		}));
	}

	/**
	 * A date is taken when the field is left: while it is typed, its year passes through others.
	 *
	 * @param control - The date field.
	 */
	protected typeDue(control: EventTarget | null): void {
		if (!(control instanceof HTMLInputElement)) return;
		this.dueControl = control;
		// An unfinished date reads as empty and would otherwise write itself back into the field.
		if (control.value !== '') this.fields.due.edit(control.value);
	}

	protected saveDue(control: EventTarget | null): void {
		if (!(control instanceof HTMLInputElement)) return;
		const field = this.fields.due;
		const server = this.task().due ?? '';
		this.dueControl = null;
		if (!this.canSave()) return;
		if (isUnfinished(control)) {
			field.edit(field.shown(server));
			field.invalid();
			return;
		}
		if (control.value !== field.shown(server)) field.edit(control.value);
		this.save('due', field, server, (due) => ({ due: due === '' ? null : due }));
	}

	protected choosePriority(control: EventTarget | null): void {
		if (!(control instanceof HTMLSelectElement)) return;
		const priority = PRIORITIES.find((value) => value === control.value);
		if (priority === undefined) return;
		this.fields.priority.edit(priority);
		this.save('priority', this.fields.priority, this.task().priority, (value) => ({
			priority: value,
		}));
	}

	protected chooseResponsible({ checked, option }: PickerChange): void {
		const server = this.task().responsible.map(keyOf);
		const key = `${option.kind}:${option.id}`;
		const others = this.fields.responsible.shown(server).filter((entry) => entry !== key);
		this.fields.responsible.edit(checked ? [...others, key] : others);
		this.save('responsible', this.fields.responsible, server, (keys) => ({
			responsible: assigneesOf(keys),
		}));
	}

	protected chooseInvolved({ checked, option }: PickerChange): void {
		const server = this.task().involved.map(({ id }) => id);
		const others = this.fields.involved.shown(server).filter((id) => id !== option.id);
		this.fields.involved.edit(checked ? [...others, option.id] : others);
		this.save('involved', this.fields.involved, server, (involved) => ({
			involved: [...involved],
		}));
	}

	protected tickDone(box: EventTarget | null): void {
		if (!(box instanceof HTMLInputElement)) return;
		const { completedAt, id, name } = this.task();
		const field = this.fields.done;
		field.edit(box.checked);
		const sent = field.take(completedAt !== null);
		if (sent === null) return;
		this.saves.queue(async () => {
			const result = await (sent.value ? this.api.complete(id) : this.api.reopen(id));
			if (result.ok) {
				field.succeeded(sent);
				return;
			}
			box.checked = !sent.value;
			this.settle('done', field, sent, result, { name });
		});
	}

	/** A sub-task stays under its parent; for a task the section is asked first. */
	protected askDuplicate(): void {
		this.duplicateProblem.set(null);
		if (this.task().parentId === null) this.askingWhere.set(true);
		else this.duplicate(null);
	}

	/**
	 * Copies the task after everything set in it is saved, so that the copy holds what is shown.
	 *
	 * @param sectionId - Where the copy of a task goes; `null` for a sub-task.
	 */
	protected duplicate(sectionId: string | null): void {
		if (this.duplicating()) return;
		this.duplicating.set(true);
		this.duplicateProblem.set(null);
		this.flush();
		const customFields = this.customFields();
		customFields.flush();
		// A choice that was refused long ago shows what the server has again: it does not count.
		const reverted = new Set(
			FIELDS.filter((field) => !isTyped(field) && this.fields[field].problem() !== null),
		);
		this.saves.queue(async () => {
			const unsaved = this.notSaved(reverted, customFields);
			if (unsaved === null) await this.sendDuplicate(sectionId);
			else {
				this.duplicateProblem.set(
					this.i18n.translate('tasks.duplicate.unsaved', { field: unsaved }),
				);
			}
			this.duplicating.set(false);
		});
	}

	/**
	 * @param reverted - Choices that were refused before and show what the server has.
	 * @param customFields - The fields of the project; the panel may have gone meanwhile.
	 * @returns The name of what the panel shows that the server does not have, or `null`.
	 */
	private notSaved(
		reverted: ReadonlySet<FieldName>,
		customFields: TaskFieldsComponent,
	): string | null {
		const field = FIELDS.find(
			(name) => name !== 'done' && this.fields[name].problem() !== null && !reverted.has(name),
		);
		if (field !== undefined) return this.i18n.translate(LABELS[field]);
		return (
			customFields.unsavedName() ??
			(this.saves.refusedSubtask === null
				? null
				: this.i18n.translate('tasks.panel.overlineSubtask'))
		);
	}

	protected closeDuplicate(): void {
		this.askingWhere.set(false);
		// Read in the dialog: not said again in the panel.
		this.duplicateProblem.set(null);
	}

	private async sendDuplicate(sectionId: string | null): Promise<void> {
		const { id, name } = this.task();
		const result = await this.api.duplicate(id, sectionId);
		if (!result.ok) {
			this.duplicateRefused(result.error);
			return;
		}
		// The person has gone elsewhere, or deletes this task: they are not taken to the copy.
		const gone = this.destroyed || this.state.deleting() === id;
		if (gone || this.router.url !== `/aufgaben/${id}`) return;
		this.askingWhere.set(false);
		this.saves.copied({ id: result.value.id, name });
		// Not waited for: the saves that follow need not wait for the page.
		// oxlint-disable-next-line eslint/no-void -- the router reports its own failures
		void this.router.navigate(['/aufgaben', result.value.id], { state: this.state.linkState() });
	}

	private duplicateRefused(code: ApiErrorCode): void {
		this.duplicateProblem.set(projectsProblemText(code, this.translator));
		// What is shown is out of date, or the rights changed.
		this.projects.reload();
		if (this.destroyed) {
			const { name } = this.task();
			const field = this.i18n.translate('tasks.duplicate.action');
			this.saves.report({ code, field, name, text: '' });
		}
	}

	protected askDelete(): void {
		this.deleteProblem.set(null);
		this.dialog()?.nativeElement.showModal();
	}

	protected cancelDelete(): void {
		this.dialog()?.nativeElement.close();
	}

	protected async confirmDelete(): Promise<void> {
		const { id, parentId, projectId } = this.task();
		if (this.state.deleting() === id) return;
		this.state.deleting.set(id);
		// What is still on its way is for a task that exists.
		await this.saves.sent();
		const result = await this.api.delete(id);
		if (!result.ok) {
			this.deletionRefused(id, result.error);
			return;
		}
		await this.leaveDeleted(parentId, projectId);
	}

	/**
	 * After a deletion: back to the parent, or to where closing leads, unless the person has left already.
	 *
	 * @param parentId - The parent of a deleted sub-task.
	 * @param projectId - The project.
	 */
	private async leaveDeleted(parentId: string | null, projectId: string): Promise<void> {
		const { id } = this.task();
		this.saves.removed = true;
		// Its sub-tasks are deleted with it.
		for (const taskId of [id, ...this.task().children.map((child) => child.id)]) {
			this.drafts.discard(taskId);
			this.uploads.discard(taskId);
		}
		if (!this.destroyed) this.dialog()?.nativeElement.close();
		// Not the address of this panel any more: the person has gone elsewhere.
		if (this.router.url === `/aufgaben/${id}`) {
			// In place of the deleted task, so "back" does not lead to it.
			const extras = { replaceUrl: true, state: this.state.linkState() };
			await (parentId === null
				? this.leave(projectId, { replaceUrl: true })
				: this.router.navigate(['/aufgaben', parentId], extras));
		}
		this.endDeletion(id);
	}

	private deletionRefused(id: string, code: ApiErrorCode): void {
		this.endDeletion(id);
		this.dialog()?.nativeElement.close();
		this.deleteProblem.set(projectsProblemText(code, this.translator));
		this.projects.reload();
	}

	/** @param id - The task whose deletion is over; a later one of another task stays noted. */
	private endDeletion(id: string): void {
		this.state.deleting.update((current) => (current === id ? null : current));
	}

	public async close(): Promise<void> {
		// The date field is not left when Escape closes the panel.
		if (this.dueControl !== null) this.saveDue(this.dueControl);
		await this.leave(this.task().projectId);
	}

	/**
	 * To the page the task was opened from, or to its project.
	 *
	 * @param projectId - The project.
	 * @param extras - Options of the navigation.
	 */
	private async leave(projectId: string, extras?: { readonly replaceUrl: true }): Promise<void> {
		const from = this.state.from();
		await this.router.navigate(from === null ? ['/projekte', projectId] : [from], extras);
	}

	/**
	 * Escape closes an open choice first, then the panel. The dialog handles its own.
	 *
	 * @param event - The key press.
	 */
	protected escape(event: Event): void {
		if (this.askingWhere() || this.dialog()?.nativeElement.open === true) return;
		const target = event.target instanceof Element ? event.target : null;
		const picker = target?.closest('details[open]');
		if (picker instanceof HTMLDetailsElement) {
			picker.open = false;
			picker.querySelector('summary')?.focus();
			return;
		}
		// oxlint-disable-next-line eslint/no-void -- the router reports its own failures
		void this.close();
	}

	/**
	 * A browser fires `blur` also for a control that is taken away with the focus, because the right to
	 * write is gone. What was typed stays then, and is told.
	 *
	 * @returns Whether a change may go to the server.
	 */
	private canSave(): boolean {
		if (this.saves.removed || this.state.deleting() === this.task().id) return false;
		return this.saves.isSameAccount() && this.canWrite();
	}

	/** Sends what was typed and not left yet, as when the address changes by keyboard. */
	private flush(): void {
		if (!this.canSave()) return;
		if (this.fields.name.unsent() !== null) this.saveName();
		if (this.fields.description.unsent() !== null) this.saveDescription();
		if (this.dueControl !== null) this.saveDue(this.dueControl);
	}

	/** Typed text that was refused goes on to the page around, so it is not gone with the panel. */
	private keepRefused(): void {
		if (this.saves.removed) return;
		this.keepTooLong();
		for (const field of TYPED) {
			const refused = this.fields[field].rejected();
			if (refused !== null) {
				this.report(field, refused.code, { text: this.typedText(field, refused.value) });
			}
		}
		const subtask = this.saves.refusedSubtask;
		if (subtask !== null) {
			this.report('name', subtask.code, { name: subtask.name, text: subtask.name });
		}
	}

	/** A text over the limit was never sent, so it is not among the refused ones. */
	private keepTooLong(): void {
		const field = this.fields.description;
		if (field.problem() !== 'invalid') return;
		const text = this.typedText('description', this.typedValue('description'));
		this.report('description', 'invalid_request', { reason: 'tasks.panel.textTooLong', text });
	}

	/**
	 * @param field - A field a person types in.
	 * @returns What was typed there.
	 */
	private typedValue(field: TypedField): RichText | string | null {
		return field === 'description'
			? this.fields.description.shown(null)
			: this.fields[field].shown('');
	}

	/**
	 * @param field - The field.
	 * @param value - What it holds.
	 * @returns What the person typed there, as words.
	 */
	private typedText(field: TypedField, value: RichText | string | null): string {
		if (value === null) return '';
		if (typeof value !== 'string') return richTextToPlainText(value);
		return field === 'due' && value !== '' ? (this.date(value) ?? '') : value;
	}

	/**
	 * Sends a field, if it differs from what the server has.
	 *
	 * @param name - The field.
	 * @param field - Its state.
	 * @param server - The loaded value.
	 * @param changes - The request for a value.
	 */
	// oxlint-disable-next-line max-params -- the field, its state, what is there and how to send it
	private save<T>(
		name: FieldName,
		field: FieldDraft<T>,
		server: T,
		changes: (value: T) => Record<string, unknown>,
	): void {
		if (!this.canSave()) return;
		const sent: Draft<T> | null = field.take(server);
		if (sent === null) return;
		const parsed = updateTaskSchema.safeParse(changes(sent.value));
		if (!parsed.success) {
			field.invalid();
			return;
		}
		this.send(name, field, sent, this.task().id, parsed.data);
	}

	// oxlint-disable-next-line max-params -- the field, what goes and where
	private send<T>(
		name: FieldName,
		field: FieldDraft<T>,
		sent: Draft<T>,
		taskId: string,
		changes: UpdateTaskRequest,
	): void {
		// The field shows what was just taken to be sent.
		const typed = isTyped(name) ? this.typedText(name, this.typedValue(name)) : '';
		this.saves.queue(async () => {
			this.settle(name, field, sent, await this.api.update(taskId, changes), { text: typed });
		});
	}

	// oxlint-disable-next-line max-params -- the field, what went, the answer and what to say of it
	private settle<T>(
		name: FieldName,
		field: FieldDraft<T>,
		sent: Draft<T>,
		result: ApiResult,
		said: Said,
	): void {
		if (result.ok) {
			field.succeeded(sent);
			return;
		}
		field.refused(sent, result.error);
		// What is shown is out of date, or the rights changed.
		this.projects.reload();
		// A panel that stays keeps the text in its field.
		if (this.destroyed) this.report(name, result.error, said);
	}

	/**
	 * Tells the page around the panel of a change that the panel cannot show any more.
	 *
	 * @param field - The field.
	 * @param code - Why.
	 * @param said - The typed text, and the name where it is not this task's.
	 * @param said.reason - Why, where the code does not say it.
	 * @param said.name - The name of another task, such as a sub-task.
	 * @param said.text - The typed text.
	 */
	private report(field: FieldName, code: ApiErrorCode, { name, reason, text = '' }: Said): void {
		const label = this.i18n.translate(LABELS[field]);
		this.saves.report({ code, field: label, name: name ?? this.task().name, reason, text });
	}

	private watchWidth(destroyRef: DestroyRef): void {
		// The test DOM has no media queries.
		if (typeof matchMedia !== 'function') return;
		const query = matchMedia(NARROW);
		const see = (): void => {
			this.narrow.set(query.matches);
		};
		see();
		query.addEventListener('change', see);
		destroyRef.onDestroy(() => {
			query.removeEventListener('change', see);
		});
	}

	private see(task: TaskDetail): void {
		this.fields.done.loaded(task.completedAt !== null);
		this.fields.name.loaded(task.name);
		this.fields.description.loaded(task.description);
		this.fields.due.loaded(task.due ?? '');
		this.fields.priority.loaded(task.priority);
		this.fields.responsible.loaded(task.responsible.map(keyOf));
		this.fields.involved.loaded(task.involved.map(({ id }) => id));
	}

	/**
	 * @param present - Who is on the task already, also those who cannot be chosen anew.
	 * @param checked - Whether an id is chosen.
	 * @returns Everyone who can be ticked.
	 */
	private personOptions(
		present: readonly PersonRef[],
		checked: (id: string) => boolean,
	): PickerOption[] {
		const offered = this.offered();
		const known = new Set(offered.map(({ id }) => id));
		return [...offered, ...present.filter(({ id }) => !known.has(id))].map((person) => ({
			checked: checked(person.id),
			id: person.id,
			inactive: !person.active,
			kind: 'person',
			name: personName(person, this.translator),
		}));
	}

	private date(due: string | null): string | null {
		return due === null ? null : formatDue(due, this.i18n.locale());
	}

	/**
	 * @param entry - An entry of the history.
	 * @param entry.actor - Who did it.
	 * @param entry.at - When.
	 * @returns What every entry names.
	 */
	private whoAndWhen({ actor, at }: Pick<TaskEvent, 'actor' | 'at'>): {
		readonly actor: string;
		readonly date: string;
	} {
		return {
			actor: personName(actor, this.translator),
			date: formatBerlinDate(new Date(at), this.i18n.locale()),
		};
	}

	private amountText(change: AmountChange): string {
		const params = this.whoAndWhen(change);
		return amountChangeText(change, params, this.translator, this.i18n.locale());
	}

	private eventText(event: TaskEvent): string {
		const params = this.whoAndWhen(event);
		if (event.kind === 'due') {
			const due = this.date(event.due ?? null);
			return due === null
				? this.i18n.translate('tasks.history.dueRemoved', params)
				: this.i18n.translate('tasks.history.dueSet', { ...params, due });
		}
		if (event.kind === 'section') {
			return this.i18n.translate('tasks.history.section', {
				...params,
				section: event.section ?? '',
			});
		}
		// The API names the author of every deleted comment.
		if (event.kind === 'commentDeleted' && event.author !== undefined) {
			return this.i18n.translate('tasks.history.commentDeleted', {
				...params,
				author: personName(event.author, this.translator),
			});
		}
		if (event.kind === 'field') return this.fieldEventText(event.fieldName ?? null, params);
		return event.kind === 'attachmentAdded' || event.kind === 'attachmentRemoved'
			? this.fileEventText(event.kind, event.file ?? null, params)
			: this.i18n.translate(`tasks.history.${event.kind}`, params);
	}

	private fieldEventText(
		field: string | null,
		params: Readonly<{ actor: string; date: string }>,
	): string {
		return field === null
			? this.i18n.translate('tasks.history.fieldGone', params)
			: this.i18n.translate('tasks.history.field', { ...params, field });
	}

	// oxlint-disable-next-line max-params -- the kind, the file and what every entry names
	private fileEventText(
		kind: 'attachmentAdded' | 'attachmentRemoved',
		file: string | null,
		params: Readonly<{ actor: string; date: string }>,
	): string {
		return file === null
			? this.i18n.translate(`tasks.history.${kind}Gone`, params)
			: this.i18n.translate(`tasks.history.${kind}`, { ...params, file });
	}
}
