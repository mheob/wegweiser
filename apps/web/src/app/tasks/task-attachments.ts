/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	effect,
	ElementRef,
	inject,
	input,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import {
	API_PATHS,
	type ApiErrorCode,
	formatBerlinDate,
	hasLevel,
	MAX_ATTACHMENT_BYTES,
	type TaskDetail,
	type Translator,
} from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { ProjectsApi } from '#/projects/projects-api';
import { projectsProblemText } from '#/projects/projects-problem-text';
import { AttachmentUploads, type Upload, type UploadProblem } from '#/tasks/attachment-uploads';
import { AttachmentsApi } from '#/tasks/attachments-api';
import { formatFileSize } from '#/tasks/file-size';
import { TaskSaves } from '#/tasks/task-saves';
import { IconComponent } from '#/ui/icon';

const PERCENT = 100;

/**
 * @param event - Something dragged over the page.
 * @returns The files of it; `null` when something else is dragged, such as a task or text.
 */
function filesOf(event: DragEvent): readonly File[] | null {
	const transfer = event.dataTransfer;
	return transfer?.types.includes('Files') === true ? [...transfer.files] : null;
}

/**
 * The files of a task with adding, downloading and deleting. What is being uploaded lives in
 * `AttachmentUploads`, so it goes on without this component. It needs the `TaskSaves` of the panel
 * around it.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { '(keydown.escape)': 'escape($event)' },
	imports: [IconComponent, ProblemAlertComponent, TPipe],
	selector: 'app-task-attachments',
	styleUrl: './task-attachments.css',
	templateUrl: './task-attachments.html',
})
export class TaskAttachments {
	public readonly task = input.required<TaskDetail>();
	/** The level of the heading, where it is not the one of its tag. */
	public readonly headingLevel = input<number | null>(null);

	private readonly api = inject(AttachmentsApi);
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly i18n = inject(I18n);
	private readonly projects = inject(ProjectsApi);
	private readonly saves = inject(TaskSaves);
	private readonly service = inject(AttachmentUploads);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);
	private destroyed = false;
	/** Uploads ended here: that they are gone is no news. */
	private readonly cancelled = new Set<string>();
	private readonly deleting = new Set<string>();

	private readonly add = viewChild<ElementRef<HTMLElement>>('add');
	private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
	private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

	/** The file the dialog asks about. */
	protected readonly confirming = signal<{ readonly id: string; readonly name: string } | null>(
		null,
	);
	protected readonly deleteProblem = signal<string | null>(null);
	/** Whether files are held over the block. */
	protected readonly over = signal(false);
	/** What arrived last, for screen readers. */
	protected readonly arrived = signal('');

	protected readonly canWrite = computed(
		() => !this.task().archived && hasLevel(this.task().level, 'write'),
	);
	/** Why nothing can be attached, `null` where it can. */
	private readonly refusal = computed<ApiErrorCode | null>(() => {
		if (this.task().archived) return 'project_archived';
		if (!this.canWrite()) return 'forbidden';
		return this.task().attachmentsEnabled ? null : 'storage_off';
	});
	protected readonly canAdd = computed(() => this.refusal() === null);
	/** Whether to say that there is no storage: only to whom it makes a difference. */
	protected readonly off = computed(
		() => !this.task().attachmentsEnabled && (this.canWrite() || this.files().length > 0),
	);
	protected readonly max = computed(() => formatFileSize(MAX_ATTACHMENT_BYTES, this.i18n.locale()));

	protected readonly files = computed(() => {
		const locale = this.i18n.locale();
		return this.task().attachments.map(({ createdAt, id, name, size, uploader }) => ({
			address: `${API_PATHS.attachments}/${id}/file`,
			date: formatBerlinDate(new Date(createdAt), locale),
			id,
			name,
			person: uploader.name ?? this.i18n.translate('audit.deletedPerson'),
			size: formatFileSize(size, locale),
		}));
	});

	private readonly taskId = computed(() => this.task().id);
	private readonly list = computed(() => this.service.uploads(this.taskId())());
	protected readonly uploads = computed(() =>
		this.list().map(({ id, name, problem, progress, retryable }) => ({
			id,
			name,
			percent: Math.floor(progress * PERCENT),
			problem:
				problem === null
					? null
					: this.i18n.translate('tasks.list.refused', { name, reason: this.reason(problem) }),
			progress,
			retryable: retryable && this.canAdd(),
		})),
	);

	public constructor() {
		effect(() => {
			const { id, name } = this.task();
			this.service.open(this, { id, name });
		});
		// Before the effect below, which tells what arrived.
		effect(() => {
			const { attachments, id } = this.task();
			// Also when a confirmation fails after the task was loaded.
			this.list();
			untracked(() => {
				this.service.arrive(
					id,
					attachments.map((file) => file.id),
				);
			});
		});
		let task: string | null = null;
		let before: readonly Upload[] = [];
		effect(() => {
			const taskId = this.taskId();
			const now = this.list();
			untracked(() => {
				if (taskId === task) this.seeGone(before.filter(({ id }) => !now.some((u) => u.id === id)));
				else this.arrived.set('');
				task = taskId;
				before = now;
			});
		});
		effect(() => {
			const dialog = this.dialog()?.nativeElement;
			if (dialog && !dialog.open) dialog.showModal();
		});
		inject(DestroyRef).onDestroy(() => {
			this.destroyed = true;
			this.service.close(this);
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

	protected choose(control: HTMLInputElement): void {
		const files = [...(control.files ?? [])];
		// The same file can be chosen again: without this, that is no change.
		control.value = '';
		this.upload(files);
	}

	protected dragOver(event: DragEvent): void {
		if (!this.canAdd() || filesOf(event) === null) return;
		// Allows the drop.
		event.preventDefault();
		this.over.set(true);
	}

	protected dragLeave({ currentTarget, relatedTarget }: DragEvent): void {
		const inside =
			currentTarget instanceof Node &&
			relatedTarget instanceof Node &&
			currentTarget.contains(relatedTarget);
		if (!inside) this.over.set(false);
	}

	protected drop(event: DragEvent): void {
		this.over.set(false);
		const files = filesOf(event);
		if (!this.canAdd() || files === null) return;
		// Otherwise the browser opens the file in place of the app.
		event.preventDefault();
		this.upload(files);
	}

	protected cancel(id: string): void {
		this.cancelled.add(id);
		this.service.cancel(id);
		this.focusAdd();
	}

	protected retry(id: string): void {
		// The button that was used goes away; the other one of the row stays.
		this.find(`[data-cancel="${id}"]`)?.focus();
		this.service.retry(id);
	}

	protected askDelete(file: { readonly id: string; readonly name: string }): void {
		if (this.deleting.has(file.id)) return;
		this.deleteProblem.set(null);
		this.confirming.set({ id: file.id, name: file.name });
	}

	/** Closed first, so that the focus returns to the button that opened it. */
	protected closeDialog(): void {
		this.dialog()?.nativeElement.close();
		this.confirming.set(null);
	}

	protected confirmDelete(): void {
		const file = this.confirming();
		if (file === null) return;
		this.closeDialog();
		const { name } = this.task();
		const over = (): void => {
			this.deleting.delete(file.id);
		};
		this.deleting.add(file.id);
		this.saves.queue(async () => {
			const result = await this.api.remove(file.id);
			if (result.ok) this.focusNext(file.id);
			else this.deletionRefused(result.error, name);
			over();
		}, over);
	}

	private deletionRefused(code: ApiErrorCode, name: string): void {
		this.projects.reload();
		this.deleteProblem.set(projectsProblemText(code, this.translator));
		if (this.destroyed) {
			const field = this.i18n.translate('tasks.attachments.heading');
			this.saves.report({ code, field, name, text: '' });
		}
	}

	private upload(files: readonly File[]): void {
		this.arrived.set('');
		// Adding may have been switched off while the browser's choice of files was open.
		this.service.add(this.task().id, files, this.refusal());
	}

	/**
	 * Before the rows go: says what arrived, and keeps the focus in the block.
	 *
	 * @param gone - The uploads that are no longer in the list.
	 */
	private seeGone(gone: readonly Upload[]): void {
		const arrived = gone.filter(({ id }) => !this.cancelled.delete(id));
		if (arrived.length > 0) {
			this.arrived.set(
				arrived
					.map(({ name }) => this.i18n.translate('tasks.attachments.uploaded', { name }))
					.join(' '),
			);
		}
		const focused = document.activeElement;
		if (gone.some(({ id }) => this.find(`#${id}`)?.contains(focused) === true)) this.focusAdd();
	}

	private focusAdd(): void {
		(this.add() ?? this.heading()).nativeElement.focus();
	}

	/**
	 * To the file after a deleted one, which is still shown until the task is loaded again. A person
	 * who is somewhere else by then stays there.
	 *
	 * @param deleted - The deleted file.
	 */
	private focusNext(deleted: string): void {
		if (this.destroyed) return;
		const focused = document.activeElement;
		if (focused !== document.body && this.find(`#file-${deleted}`)?.contains(focused) !== true) {
			return;
		}
		const ids = this.files().map(({ id }) => id);
		const next = ids.slice(ids.indexOf(deleted) + 1).find((id) => !this.deleting.has(id));
		const target = next === undefined ? null : this.find(`#file-${next} :is(a, button)`);
		if (target === null) this.focusAdd();
		else target.focus();
	}

	private find(selector: string): HTMLElement | null {
		return this.host.nativeElement.querySelector<HTMLElement>(selector);
	}

	private reason(problem: UploadProblem): string {
		if (problem === 'empty' || problem === 'type' || problem === 'unclear') {
			return this.i18n.translate(`tasks.attachments.${problem}`);
		}
		return problem === 'tooLarge'
			? this.i18n.translate('tasks.attachments.tooLarge', { max: this.max() })
			: projectsProblemText(problem, this.translator);
	}
}
