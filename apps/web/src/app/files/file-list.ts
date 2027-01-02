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
	type ApiErrorCode,
	type Attachment,
	formatBerlinDate,
	MAX_ATTACHMENT_BYTES,
	type Translator,
} from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { SessionStore } from '#/auth/session-store';
import { AttachmentUploads, type Upload, type UploadProblem } from '#/files/attachment-uploads';
import { AttachmentsApi } from '#/files/attachments-api';
import { type FileOwner, isSameOwner, OWNER_TEXTS } from '#/files/file-owner';
import { fileProblemReason, fileProblemText } from '#/files/file-problem-text';
import { FileReloads } from '#/files/file-reloads';
import { formatFileSize } from '#/files/file-size';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { LostSaves } from '#/tasks/lost-saves';
import { IconComponent } from '#/ui/icon';

const PERCENT = 100;

/** Sends one change when its turn comes, or calls `skipped` where it is not sent any more. */
type ChangeQueue = (send: () => Promise<void>, skipped: () => void) => void;

/** @param send - Sends one change, right away. */
function sendNow(send: () => Promise<void>): void {
	// oxlint-disable-next-line eslint/no-void -- its end shows in the list; it does not throw
	void send();
}

/**
 * @param event - Something dragged over the page.
 * @returns The files of it; `null` when something else is dragged, such as a task or text.
 */
function filesOf(event: DragEvent): readonly File[] | null {
	const transfer = event.dataTransfer;
	return transfer?.types.includes('Files') === true ? [...transfer.files] : null;
}

/**
 * The files of a task or an execution with adding, downloading and deleting. What is being uploaded
 * lives in `AttachmentUploads`, so it goes on without this component. Who may do what is decided by
 * the component around it.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { '(keydown.escape)': 'escape($event)' },
	imports: [IconComponent, ProblemAlertComponent, TPipe],
	selector: 'app-file-list',
	styleUrl: './file-list.css',
	templateUrl: './file-list.html',
})
class FileList {
	public readonly owner = input.required<FileOwner>();
	/** The name of the owner, for a failure after it was closed. */
	public readonly ownerName = input.required<string>();
	public readonly files = input.required<readonly Attachment[]>();
	/** Why the person cannot change the files, `null` where they can. */
	public readonly refusal = input.required<ApiErrorCode | null>();
	/** Whether there is a storage: without one, files can only be deleted. */
	public readonly enabled = input.required<boolean>();
	/** The level of the heading, where it is not the one of its tag. */
	public readonly headingLevel = input<number | null>(null);
	/** The id of the heading above, where a page shows several lists: it tells their regions apart. */
	public readonly within = input<string | null>(null);
	/** Puts a deletion behind other changes of the owner. */
	public readonly queue = input<ChangeQueue>(sendNow);

	private readonly api = inject(AttachmentsApi);
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly i18n = inject(I18n);
	private readonly lostSaves = inject(LostSaves);
	private readonly reloads = inject(FileReloads);
	private readonly service = inject(AttachmentUploads);
	private readonly session = inject(SessionStore);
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

	protected readonly canWrite = computed(() => this.refusal() === null);
	/** Why nothing can be added, `null` where it can. */
	private readonly addRefusal = computed(
		() => this.refusal() ?? (this.enabled() ? null : 'storage_off'),
	);
	protected readonly canAdd = computed(() => this.addRefusal() === null);
	/** Whether to say that there is no storage: only to whom it makes a difference. */
	protected readonly off = computed(
		() => !this.enabled() && (this.canWrite() || this.files().length > 0),
	);
	protected readonly max = computed(() => formatFileSize(MAX_ATTACHMENT_BYTES, this.i18n.locale()));

	/** The same object until another owner is shown: the page may make a new one with each load. */
	private readonly shown = computed(() => this.owner(), { equal: isSameOwner });
	/** The ids of the elements. A page shows one task, but several executions. */
	protected readonly ids = computed(() => {
		const { id, kind } = this.shown();
		const suffix = kind === 'task' ? '' : `-${id}`;
		return {
			add: `file-add${suffix}`,
			deleteConfirm: `file-delete-confirm${suffix}`,
			deleteTitle: `file-delete-title${suffix}`,
			hint: `file-hint${suffix}`,
			title: `${kind}-files-title${suffix}`,
		};
	});

	protected readonly label = computed(() =>
		[this.within(), this.ids().title].filter((id) => id !== null).join(' '),
	);

	protected readonly rows = computed(() => {
		const locale = this.i18n.locale();
		return this.files().map(({ createdAt, id, name, size, uploader }) => ({
			address: this.api.address(this.shown(), id),
			date: formatBerlinDate(new Date(createdAt), locale),
			id,
			name,
			person: uploader.name ?? this.i18n.translate('audit.deletedPerson'),
			size: formatFileSize(size, locale),
		}));
	});

	private readonly list = computed(() => this.service.uploads(this.shown())());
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
			this.service.open(this, { ...this.shown(), name: this.ownerName() });
		});
		// Before the effect below, which tells what arrived.
		effect(() => {
			const owner = this.shown();
			const files = this.files();
			// Also when a confirmation fails after the owner was loaded.
			this.list();
			untracked(() => {
				this.service.arrive(
					owner,
					files.map((file) => file.id),
				);
			});
		});
		let last: FileOwner | null = null;
		let before: readonly Upload[] = [];
		effect(() => {
			const owner = this.shown();
			const now = this.list();
			untracked(() => {
				if (owner === last) this.seeGone(before.filter(({ id }) => !now.some((u) => u.id === id)));
				else this.arrived.set('');
				last = owner;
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
	 * Escape in the dialog closes the dialog, which the browser does itself, not the page around.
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
		const owner = this.shown();
		const name = this.ownerName();
		const account = this.session.me()?.id;
		const over = (): void => {
			this.deleting.delete(file.id);
		};
		this.deleting.add(file.id);
		this.queue()(async () => {
			const result = await this.api.remove(owner, file.id);
			if (result.ok) this.focusNext(file.id);
			else this.deletionRefused(result.error, { account, name, owner });
			over();
		}, over);
	}

	/**
	 * @param code - Why.
	 * @param file - Whose file it is.
	 * @param file.account - Who deleted it.
	 * @param file.name - The name of the owner.
	 * @param file.owner - The owner.
	 */
	private deletionRefused(
		code: ApiErrorCode,
		file: {
			readonly account: string | undefined;
			readonly name: string;
			readonly owner: FileOwner;
		},
	): void {
		const { account, name, owner } = file;
		this.reloads.reload(owner);
		this.deleteProblem.set(fileProblemText(code, this.translator));
		// Only the one who deleted it learns of it.
		if (!this.destroyed || account === undefined || account !== this.session.me()?.id) return;
		const field = this.i18n.translate('tasks.attachments.heading');
		const reason = fileProblemReason(code);
		this.lostSaves.add({ account, code, field, name, reason, text: '' });
	}

	private upload(files: readonly File[]): void {
		this.arrived.set('');
		// Adding may have been switched off while the browser's choice of files was open.
		this.service.add(this.shown(), files, this.addRefusal());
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
	 * To the file after a deleted one, which is still shown until the owner is loaded again. A person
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
		if (problem === 'unclear') {
			return this.i18n.translate(OWNER_TEXTS[this.shown().kind].unclear);
		}
		if (problem === 'empty' || problem === 'type') {
			return this.i18n.translate(`tasks.attachments.${problem}`);
		}
		return problem === 'tooLarge'
			? this.i18n.translate('tasks.attachments.tooLarge', { max: this.max() })
			: fileProblemText(problem, this.translator);
	}
}

export type { ChangeQueue };
export { FileList };
