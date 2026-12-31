/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM and document types are mutable */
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
import {
	type ApiErrorCode,
	type Comment,
	createCommentSchema,
	formatBerlinDateTime,
	hasLevel,
	type PersonRef,
	type RichText,
	richTextToPlainText,
	sameRichText,
	type TaskDetail,
	type Translator,
} from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { ProblemAlertComponent } from '#/auth/problem-alert';
import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { ProjectsApi } from '#/projects/projects-api';
import { projectsProblemText } from '#/projects/projects-problem-text';
import { RichTextEditorComponent } from '#/rich-text/rich-text-editor';
import { RichTextViewComponent } from '#/rich-text/rich-text-view';
import { CommentDrafts, type CommentProblem } from '#/tasks/comment-drafts';
import { TaskSaves } from '#/tasks/task-saves';
import { TasksApi } from '#/tasks/tasks-api';
import { IconComponent } from '#/ui/icon';

/** Where the focus goes: the editor of a new comment, or of the edit of one. */
const NEW = 'new';
const NOT_FOUND = -1;

/** A saved edit, shown until a load of the task brings it. */
interface Saved {
	readonly body: RichText;
	/** `editedAt` of the comment that was loaded when it was saved. */
	readonly before: string | null;
}

/**
 * @param comment - A loaded comment.
 * @param saved - What was last saved for it here.
 * @returns What it says now: the saved text until a load brings a change.
 */
function shownBody(comment: Comment, saved: Saved | undefined): RichText {
	return saved !== undefined && saved.before === comment.editedAt ? saved.body : comment.body;
}

/**
 * The comments of a task with writing, editing and deleting. What is being written lives in
 * `CommentDrafts`, so it outlasts this component, and no answer of the server is written into an
 * editor. It needs the `TaskSaves` of the panel around it.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { '(keydown.escape)': 'escape($event)' },
	imports: [
		IconComponent,
		ProblemAlertComponent,
		// Used only inside `@defer`, so the editor stays a chunk of its own.
		RichTextEditorComponent,
		RichTextViewComponent,
		TPipe,
	],
	selector: 'app-task-comments',
	styleUrl: './task-comments.css',
	templateUrl: './task-comments.html',
})
export class TaskComments {
	public readonly task = input.required<TaskDetail>();
	/** The level of the heading, where it is not the one of its tag. */
	public readonly headingLevel = input<number | null>(null);
	/** How far a heading of a comment moves down. */
	public readonly headingOffset = input(3);

	private readonly api = inject(TasksApi);
	private readonly drafts = inject(CommentDrafts);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly projects = inject(ProjectsApi);
	private readonly saves = inject(TaskSaves);
	private readonly session = inject(SessionStore);
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);
	private destroyed = false;
	/** The key of the new comment, for when the account may have changed. */
	private writtenOn: string | null = null;
	private readonly deleting = new Set<string>();

	private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
	private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
	// Not queried by class: that would load the editor with this component.
	private readonly editors = viewChildren<{ readonly focus: () => void }>('editor');
	private readonly editorHosts = viewChildren<string, ElementRef<HTMLElement>>('editor', {
		read: ElementRef,
	});

	/** The editor that takes the focus as soon as it is there. */
	private readonly wanted = signal<string | null>(null);
	private readonly saved = signal<ReadonlyMap<string, Saved>>(new Map());
	protected readonly confirming = signal<string | null>(null);
	protected readonly deleteProblem = signal<string | null>(null);

	protected readonly canWrite = computed(
		() => !this.task().archived && hasLevel(this.task().level, 'comment'),
	);
	private readonly newKey = computed(() => this.drafts.key(this.task().id));
	private readonly newDraft = computed(() => this.drafts.get(this.newKey()));

	protected readonly fresh = computed(() => {
		const draft = this.newDraft();
		const body = draft?.body ?? null;
		return {
			body,
			generation: draft?.generation ?? 0,
			idle: body === null || (draft !== undefined && draft.sending !== null),
			problem: this.problemText(draft?.problem ?? null),
			typed: body === null ? '' : richTextToPlainText(body),
		};
	});

	protected readonly rows = computed(() => {
		const canWrite = this.canWrite();
		const own = this.session.me()?.id;
		const manages = hasLevel(this.task().level, 'manage');
		return this.task().comments.map((comment) => {
			const draft = this.drafts.get(this.drafts.key(this.task().id, comment.id));
			const saved = this.saved().get(comment.id);
			const mine = comment.author.id === own;
			const body = draft?.body ?? null;
			return {
				body: shownBody(comment, saved),
				date: formatBerlinDateTime(new Date(comment.createdAt), this.i18n.locale()),
				deletable: canWrite && (mine || manages),
				edit:
					canWrite && draft
						? {
								body,
								idle: body === null || draft.sending !== null,
								problem: this.problemText(draft.problem),
								sending: draft.sending !== null,
							}
						: null,
				editable: canWrite && mine,
				edited: comment.editedAt !== null,
				id: comment.id,
				name: this.personName(comment.author),
				// The rights or the archive took the editor away: what was typed is still said.
				stranded:
					!canWrite && body !== null && !sameRichText(body, draft?.original ?? null)
						? richTextToPlainText(body)
						: null,
			};
		});
	});

	/** Why the writing went away, for what is left of it. */
	protected readonly lockedText = computed(() =>
		projectsProblemText(this.task().archived ? 'project_archived' : 'forbidden', this.translator),
	);

	public constructor() {
		effect(() => {
			const wanted = this.wanted();
			const hosts = this.editorHosts();
			const editors = this.editors();
			if (wanted === null) return;
			// After rendering: the editor has its id then.
			afterNextRender(
				() => {
					const index = hosts.findIndex(
						({ nativeElement }) => nativeElement.id === `comment-editor-${wanted}`,
					);
					if (index === NOT_FOUND || untracked(this.wanted) !== wanted) return;
					editors[index]?.focus();
					this.wanted.set(null);
				},
				{ injector: this.injector },
			);
		});
		effect(() => {
			const dialog = this.dialog()?.nativeElement;
			if (dialog && !dialog.open) dialog.showModal();
		});
		effect(() => {
			const task = this.task();
			untracked(() => {
				this.writtenOn ??= this.newKey();
				this.keepOrphans(task);
			});
		});
		// Without the right to write, what was typed is only shown.
		effect(() => {
			const locked = !this.canWrite();
			const { id } = this.task();
			const edits = this.drafts.editsOf(id).map((commentId) => this.drafts.key(id, commentId));
			for (const key of [this.newKey(), ...edits]) this.drafts.lock(key, locked);
		});
		inject(DestroyRef).onDestroy(() => {
			this.destroyed = true;
			if (this.writtenOn !== null) this.drafts.closeUnchanged(this.writtenOn);
		});
	}

	/**
	 * Escape in the dialog closes the dialog, which the browser does itself, not the task.
	 *
	 * @param event - The key press.
	 */
	protected escape(event: Event): void {
		if (this.confirming() !== null) event.stopPropagation();
	}

	protected type(body: RichText | null, commentId?: string): void {
		this.drafts.set(this.drafts.key(this.task().id, commentId), body);
	}

	protected send(): void {
		const key = this.newKey();
		const { id, name } = this.task();
		const body = this.checked(key);
		if (body === null) return;
		// The editor is made anew, empty.
		this.keepTyping();
		this.drafts.send(key, body);
		this.queue(key, name, async () => this.api.addComment(id, body));
	}

	protected edit(commentId: string): void {
		const comment = this.task().comments.find((other) => other.id === commentId);
		if (comment === undefined) return;
		const body = shownBody(comment, this.saved().get(commentId));
		this.drafts.open(this.drafts.key(this.task().id, commentId), body);
		this.wanted.set(commentId);
	}

	protected cancel(commentId: string): void {
		const key = this.drafts.key(this.task().id, commentId);
		const draft = this.drafts.get(key);
		if (draft !== undefined && draft.sending !== null) return;
		this.drafts.clear(key);
		this.focusEditButton(commentId);
	}

	protected save(commentId: string): void {
		const key = this.drafts.key(this.task().id, commentId);
		const comment = this.task().comments.find((other) => other.id === commentId);
		const body = this.checked(key);
		if (body === null || comment === undefined) return;
		this.drafts.send(key, body);
		this.queue(
			key,
			this.task().name,
			async () => this.api.updateComment(commentId, body),
			() => {
				this.saved.update((saved) =>
					new Map(saved).set(commentId, { before: comment.editedAt, body }),
				);
				if (this.drafts.get(key) === undefined) this.focusEditButton(commentId);
			},
		);
	}

	protected askDelete(commentId: string): void {
		if (this.deleting.has(commentId)) return;
		this.deleteProblem.set(null);
		this.confirming.set(commentId);
	}

	/** Closed first, so that the focus returns to the button that opened it. */
	protected closeDialog(): void {
		this.dialog()?.nativeElement.close();
		this.confirming.set(null);
	}

	protected confirmDelete(): void {
		const commentId = this.confirming();
		if (commentId === null) return;
		this.closeDialog();
		const key = this.drafts.key(this.task().id, commentId);
		const { name } = this.task();
		const over = (): void => {
			this.deleting.delete(commentId);
		};
		this.deleting.add(commentId);
		this.saves.queue(async () => {
			const result = await this.api.deleteComment(commentId);
			over();
			if (result.ok) {
				this.focusHeading(commentId);
				this.drafts.clear(key);
				return;
			}
			this.projects.reload();
			this.deleteProblem.set(projectsProblemText(result.error, this.translator));
			if (this.destroyed) this.report(result.error, name, '');
		}, over);
	}

	/**
	 * A person who is somewhere else than at the deleted comment stays there.
	 *
	 * @param commentId - The deleted comment.
	 */
	private focusHeading(commentId: string): void {
		if (this.destroyed) return;
		const comment = this.host.nativeElement.querySelector(`#comment-${commentId}`);
		const active = document.activeElement;
		if (active === document.body || comment?.contains(active) === true) {
			this.heading().nativeElement.focus();
		}
	}

	/**
	 * @param key - The draft.
	 * @returns What can be sent; `null` without text, while it is on its way, or over the limits.
	 */
	private checked(key: string): RichText | null {
		const draft = this.drafts.get(key);
		const body = draft?.body ?? null;
		if (body === null || draft?.sending !== null) return null;
		const parsed = createCommentSchema.safeParse({ body });
		if (parsed.success) return parsed.data.body;
		this.drafts.invalid(key);
		return null;
	}

	// oxlint-disable-next-line max-params -- the draft, the task, what goes and what follows
	private queue(
		key: string,
		name: string,
		request: () => Promise<ApiResult>,
		done?: () => void,
	): void {
		this.saves.queue(
			async () => {
				const result = await request();
				if (result.ok) {
					this.drafts.succeeded(key);
					done?.();
					return;
				}
				this.sendRefused(key, name, result.error);
			},
			// Another account is signed in, or none: the text comes back to the one who typed it.
			() => {
				this.sendRefused(key, name, 'unauthenticated');
			},
		);
	}

	// oxlint-disable-next-line max-params -- the draft, the task and why
	private sendRefused(key: string, name: string, code: ApiErrorCode): void {
		const sent = this.drafts.get(key)?.sending ?? null;
		// A refused new comment comes back in an editor made anew.
		if (key === this.newKey()) this.keepTyping();
		this.drafts.refused(key, code);
		// What is shown is out of date, or the rights changed.
		this.projects.reload();
		if (this.destroyed && sent !== null) this.report(code, name, richTextToPlainText(sent));
	}

	/**
	 * An edit of a comment that someone deleted cannot be saved: its text is handed on.
	 *
	 * @param task - The loaded task.
	 */
	private keepOrphans(task: TaskDetail): void {
		const present = new Set(task.comments.map(({ id }) => id));
		for (const commentId of this.drafts.editsOf(task.id).filter((id) => !present.has(id))) {
			this.drop(this.drafts.key(task.id, commentId), task.name);
		}
	}

	private drop(key: string, name: string): void {
		const draft = this.drafts.get(key);
		if (draft === undefined || draft.sending !== null) return;
		this.drafts.clear(key);
		if (draft.body !== null && !sameRichText(draft.body, draft.original)) {
			this.report('not_found', name, richTextToPlainText(draft.body));
		}
	}

	private report(code: ApiErrorCode, name: string, text: string): void {
		const field = this.i18n.translate('tasks.comments.heading');
		this.saves.report({ code, field, name, text });
	}

	private problemText(problem: CommentProblem | null): string | null {
		if (problem === null) return null;
		if (problem === 'invalid') return this.i18n.translate('tasks.panel.textTooLong');
		return projectsProblemText(problem, this.translator);
	}

	private personName(person: PersonRef): string {
		return person.name ?? this.i18n.translate('audit.deletedPerson');
	}

	/** Whoever is writing the new comment keeps the focus when its editor is replaced. */
	private keepTyping(): void {
		if (this.destroyed) return;
		const editor = this.host.nativeElement.querySelector(`#comment-editor-${NEW}`);
		if (editor?.contains(document.activeElement) !== true) return;
		afterNextRender(
			() => {
				this.wanted.set(NEW);
			},
			{ injector: this.injector },
		);
	}

	/**
	 * Once the edit is gone; a person who is somewhere else by then stays there.
	 *
	 * @param commentId - The comment whose button takes the focus.
	 */
	private focusEditButton(commentId: string): void {
		if (this.destroyed) return;
		const host = this.host.nativeElement;
		const active = document.activeElement;
		const form = host.querySelector(`#comment-edit-${commentId}`);
		if (active !== document.body && form?.contains(active) !== true) return;
		afterNextRender(
			() => {
				host.querySelector<HTMLElement>(`[data-edit="${commentId}"]`)?.focus();
			},
			{ injector: this.injector },
		);
	}
}
