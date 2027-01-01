/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	afterNextRender,
	computed,
	DestroyRef,
	effect,
	ElementRef,
	inject,
	Injector,
	signal,
	untracked,
} from '@angular/core';
import type { ApiErrorCode, MessageKey, MessageParams } from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { I18n } from '#/i18n/i18n';
import { inTurn } from '#/projects/in-turn';
import { ProjectsApi } from '#/projects/projects-api';
import { projectsProblemText } from '#/projects/projects-problem-text';
import { type Draft, FieldDraft } from '#/tasks/field-draft';

/** What has a name and a place among others, such as a section. */
interface Named {
	readonly id: string;
	readonly name: string;
}

/** What the rows are called. Each text takes the `name` of its row, and the `context`. */
interface RowTexts {
	readonly added: MessageKey;
	readonly delete: MessageKey;
	readonly deleted: MessageKey;
	readonly down: MessageKey;
	readonly name: MessageKey;
	readonly save: MessageKey;
	readonly up: MessageKey;
}

interface RowsSetup<T extends Named> {
	/** The id of the field for a new name. */
	readonly adderId: () => string;
	readonly archived: () => boolean;
	/** What else the texts name, such as the field of an option. */
	readonly context?: () => MessageParams;
	/**
	 * @returns Whether a row that a load no longer has takes something along that the person must hear
	 *   of here, such as an open dialog inside it.
	 */
	readonly engaged?: (id: string) => boolean;
	/** Reads a row as it is now, for the new number after `usage_changed`; `undefined` if it is gone. */
	readonly latest?: (id: string) => Promise<ApiResult<T | undefined>>;
	/** The start of the ids of the elements of a row. */
	readonly prefix: string;
	/** In their order. Every load answers with a new list. */
	readonly rows: () => readonly T[];
	/** @returns The name as the server takes it, `undefined` for one it refuses. */
	readonly parse: (typed: string) => string | undefined;
	readonly texts: RowTexts;
	readonly update: (
		id: string,
		changes: { readonly index: number } | { readonly name: string },
	) => Promise<ApiResult>;
}

/** The last row of a list. */
const LAST = -1;

type Direction = 'down' | 'up';

const STEPS: Readonly<Record<Direction, number>> = { down: 1, up: -1 };

/**
 * A list whose rows are added, renamed, moved and deleted in the project settings. Create it in a
 * field of the component that shows the list. Writes go to the server one after the other. After a
 * move or a deletion the next move waits for the load that shows it, as the place it sends is only
 * right for the order on screen. What was typed stays until the server has it.
 */
class NamedRows<T extends Named> {
	private readonly api = inject(ProjectsApi);
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private destroyed = false;

	private readonly drafts = new Map<string, FieldDraft<string>>();
	private readonly inTurn = inTurn();
	/** After a move or a deletion, until a load shows it: the id of the element that keeps the focus. */
	private readonly pending = signal<string | null>(null);
	private reorderAgreed = false;
	/** Whether rows arrived since `reorderAgreed`. */
	private reorderArrived = false;

	public readonly newName = signal('');
	public readonly adding = signal(false);
	public readonly addProblem = signal<string | null>(null);
	/** A refusal that has no field of its own. */
	public readonly notice = signal<string | null>(null);
	public readonly status = signal<string | null>(null);

	/** The rows of the load before. */
	private before: readonly T[] = [];
	/** The rows deleted here: that they go away is no news. */
	private readonly deletedHere = new Set<string>();
	/** Changes whose answer is not there yet. */
	private unanswered = 0;

	/** What the open dialog asks about: the row as the person was told of it, and its place then. */
	private readonly asked = signal<{ readonly index: number; readonly row: T } | null>(null);
	public readonly deleting = signal(false);
	public readonly deleteProblem = signal<string | null>(null);

	public readonly all = computed(() => this.setup.rows());
	public readonly archived = computed(() => this.setup.archived());
	/** The row the dialog asks about, as last loaded. */
	public readonly doomed = computed(
		() => this.all().find((row) => row.id === this.asked()?.row.id) ?? null,
	);
	/** The same row as the person was told of it: a load does not change it under their click. */
	public readonly told = computed(() => this.asked()?.row ?? null);
	/** No row can be moved or deleted: the project is archived, or the order is about to change. */
	public readonly fixed = computed(() => this.archived() || this.pending() !== null);

	public constructor(private readonly setup: RowsSetup<T>) {
		inject(DestroyRef).onDestroy(() => {
			this.destroyed = true;
		});
		effect(() => {
			const rows = this.all();
			untracked(() => {
				for (const { id, name } of rows) this.drafts.get(id)?.loaded(name);
				this.reorderArrived = this.reorderAgreed;
				this.closeVanished();
				this.takeOver();
				this.before = rows;
			});
		});
		effect(() => {
			this.all();
			// An answer that was on its way during the change is older: another load follows it.
			if (!this.api.upToDate()) return;
			untracked(() => {
				this.settleOrder();
			});
		});
	}

	public get adderId(): string {
		return this.setup.adderId();
	}

	/**
	 * @param part - Which text.
	 * @param name - The name of the row.
	 * @returns The text in the language shown.
	 */
	public text(part: keyof RowTexts, name: string): string {
		return this.i18n.translate(this.setup.texts[part], { ...this.setup.context?.(), name });
	}

	/** @returns Whether a dialog is open, an answer is missing or a refusal is on screen. */
	public engaged(): boolean {
		return (
			this.asked() !== null ||
			this.unanswered > 0 ||
			this.notice() !== null ||
			this.addProblem() !== null ||
			[...this.drafts.values()].some((draft) => draft.rejected() !== null)
		);
	}

	/** Moves the focus to the field for a new name. */
	public focusAdder(): void {
		this.focus(this.adderId);
	}

	/**
	 * @param part - What of the row.
	 * @param row - The row.
	 * @returns The id of that element.
	 */
	public elementId(part: 'delete' | 'error' | 'name' | 'note' | Direction, row: Named): string {
		return `${this.setup.prefix}-${part}-${row.id}`;
	}

	public name(row: Named): string {
		return this.draft(row.id).shown(row.name);
	}

	public nameProblem(row: Named): string | null {
		const code = this.draft(row.id).problem();
		if (code === null) return null;
		return code === 'invalid'
			? this.i18n.translate('projects.settings.nameError')
			: this.reason(code);
	}

	public edit(row: Named, typed: string): void {
		this.draft(row.id).edit(typed);
		this.status.set(null);
	}

	public async rename(row: Named): Promise<void> {
		const draft = this.draft(row.id);
		const sent = this.takeName(row, draft);
		if (sent === null) return;
		this.status.set(null);
		this.notice.set(null);
		await this.queue(async () => {
			const result = await this.setup.update(row.id, { name: sent.value });
			if (result.ok) {
				draft.succeeded(sent);
				this.status.set(this.i18n.translate('projects.settings.saved'));
				return;
			}
			draft.refused(sent, result.error);
			// A row that is gone has no place for its message.
			if (result.error === 'not_found') this.report(row.name, result.error);
			this.api.reload();
		});
	}

	/**
	 * @param index - The place of the row.
	 * @param direction - Where it should go.
	 * @returns Whether it cannot go there now.
	 */
	public blocked(index: number, direction: Direction): boolean {
		const target = index + STEPS[direction];
		return this.fixed() || target < 0 || target >= this.all().length;
	}

	public async move(row: Named, index: number, direction: Direction): Promise<void> {
		if (this.blocked(index, direction)) return;
		this.pending.set(this.elementId(direction, row));
		this.notice.set(null);
		this.status.set(null);
		await this.queue(async () => {
			const result = await this.setup.update(row.id, { index: index + STEPS[direction] });
			if (result.ok) {
				this.reorderAgreed = true;
				return;
			}
			this.pending.set(null);
			this.report(row.name, result.error);
			this.api.reload();
		});
	}

	public typeNew(typed: string): void {
		this.newName.set(typed);
		this.addProblem.set(null);
		this.status.set(null);
	}

	/** @returns The name of a row to add, or `null` if nothing is to be sent; the field says why. */
	public takeNewName(): string | null {
		if (this.archived() || this.adding()) return null;
		const name = this.setup.parse(this.newName());
		this.addProblem.set(
			name === undefined ? this.i18n.translate('projects.settings.nameError') : null,
		);
		return name ?? null;
	}

	/**
	 * @param name - What `takeNewName` returned.
	 * @param create - Sends the new row.
	 */
	public async add(name: string, create: () => Promise<ApiResult<unknown>>): Promise<void> {
		const typed = this.newName();
		this.adding.set(true);
		await this.queue(async () => {
			const result = await create();
			this.adding.set(false);
			if (result.ok) {
				// What was typed meanwhile stays.
				if (this.newName() === typed) this.newName.set('');
				this.status.set(this.text('added', name));
				return;
			}
			this.addProblem.set(this.reason(result.error));
			this.api.reload();
		});
	}

	public askDelete({ id }: Named): void {
		const row = this.all().find((entry) => entry.id === id);
		if (this.fixed() || row === undefined) return;
		this.deleteProblem.set(null);
		this.status.set(null);
		this.notice.set(null);
		this.asked.set({ index: this.all().indexOf(row), row });
	}

	public dismiss(): void {
		this.asked.set(null);
	}

	/**
	 * After `usage_changed` the dialog stays busy until the new number is there: the reason and the
	 * number belong together.
	 *
	 * @param send - Sends the deletion of the row, given as the person was told of it.
	 */
	public async remove(send: (row: T) => Promise<ApiResult>): Promise<void> {
		const asked = this.asked();
		if (asked === null || this.deleting()) return;
		const { row } = asked;
		this.deleting.set(true);
		this.deleteProblem.set(null);
		await this.queue(async () => {
			const answer = await send(row);
			const result =
				!answer.ok && answer.error === 'usage_changed' ? await this.askAnew(row.id) : answer;
			this.deleting.set(false);
			if (result.ok) {
				this.deleted(asked);
				return;
			}
			// A row that is gone takes its dialog along.
			if (result.error === 'not_found') this.report(this.lastName(row), result.error);
			if (this.asksAbout(row.id)) this.deleteProblem.set(this.reason(result.error));
			this.closeVanished();
			this.api.reload();
		});
	}

	/**
	 * Reads the row anew for the dialog. It is a request of its own, sent after the refusal: a load
	 * that was on its way before may still have the old number.
	 *
	 * @param id - The row whose number has changed.
	 * @returns The refusal to show; `usage_changed` only once the dialog has the new number.
	 */
	private async askAnew(id: string): Promise<ApiResult<never>> {
		const latest = await this.setup.latest?.(id);
		if (latest?.ok === false) return latest;
		const row = latest?.value;
		if (row === undefined) return { error: 'not_found', ok: false };
		// The row may have gone away meanwhile, and the dialog of another one be open.
		this.asked.update((asked) => (asked?.row.id === id ? { ...asked, row } : asked));
		return { error: 'usage_changed', ok: false };
	}

	private asksAbout(id: string): boolean {
		return this.asked()?.row.id === id;
	}

	/**
	 * @param row - A row as it once was.
	 * @returns Its name in the newest load that had it: the one the dialog shows.
	 */
	private lastName(row: Named): string {
		return [...this.all(), ...this.before].find(({ id }) => id === row.id)?.name ?? row.name;
	}

	/**
	 * Closes the dialog; the focus goes to the row after the deleted one, or before it.
	 *
	 * @param asked - What the dialog asked about.
	 * @param asked.index - The place of the row when the dialog opened.
	 * @param asked.row - The deleted row, maybe still on screen.
	 */
	private deleted({ index, row }: { readonly index: number; readonly row: Named }): void {
		const rows = this.all();
		const shown = rows.find(({ id }) => id === row.id);
		const target = this.neighbor(
			rows.filter(({ id }) => id !== row.id),
			// A load may have shown the deletion before its answer came.
			shown === undefined ? index : rows.indexOf(shown),
		);
		this.deletedHere.add(row.id);
		if (this.asksAbout(row.id)) this.asked.set(null);
		this.status.set(this.text('deleted', this.lastName(row)));
		// The order on screen still has the deleted row: no move until it is gone.
		this.focus(target);
		this.pending.set(target);
		this.reorderAgreed = true;
	}

	/**
	 * @param rows - The rows that are left.
	 * @param index - The place of the one that is gone.
	 * @returns The id of the element that takes the focus instead.
	 */
	private neighbor(rows: readonly Named[], index: number): string {
		const next = rows.at(index) ?? rows.at(LAST);
		return next === undefined ? this.adderId : this.elementId('name', next);
	}

	/**
	 * @param row - The row whose field was submitted.
	 * @param draft - Its field.
	 * @returns The new name to send, or `null` for nothing.
	 */
	private takeName(row: Named, draft: FieldDraft<string>): Draft<string> | null {
		if (this.archived()) return null;
		const typed = draft.shown(row.name);
		const name = this.setup.parse(typed);
		if (name === undefined) {
			draft.invalid();
			return null;
		}
		if (typed !== name) draft.edit(name);
		return draft.take(row.name);
	}

	/** @param change - Sends a change, once every earlier one has its answer. */
	private async queue(change: () => Promise<void>): Promise<void> {
		this.unanswered += 1;
		await this.inTurn(change);
		this.unanswered -= 1;
	}

	private draft(id: string): FieldDraft<string> {
		let draft = this.drafts.get(id);
		if (draft === undefined) {
			draft = new FieldDraft<string>((first, second) => first === second);
			this.drafts.set(id, draft);
		}
		return draft;
	}

	/** A load asked after the agreed change of the order is there: the buttons work again. */
	private settleOrder(): void {
		const target = this.pending();
		if (!this.reorderArrived || target === null) return;
		this.reorderAgreed = false;
		this.reorderArrived = false;
		this.pending.set(null);
		this.focus(target, true);
	}

	/**
	 * Someone else deleted the row the dialog asks about: it closes, the page says so and the focus
	 * goes to the row now in its place.
	 */
	private closeVanished(): void {
		const asked = this.asked();
		if (asked === null || this.doomed() !== null || this.deleting()) return;
		this.asked.set(null);
		this.report(this.lastName(asked.row), 'not_found');
		this.focus(this.neighbor(this.all(), asked.index));
	}

	/**
	 * A row went away with something inside it that the person was busy with: the list says so, and
	 * catches the focus if it was in there.
	 */
	private takeOver(): void {
		const present = new Set(this.all().map(({ id }) => id));
		const row = this.before.find(
			({ id }) =>
				!present.has(id) &&
				!this.deletedHere.has(id) &&
				id !== this.asked()?.row.id &&
				this.setup.engaged?.(id) === true,
		);
		if (row === undefined) return;
		this.report(row.name, 'not_found');
		this.focus(this.neighbor(this.all(), this.before.indexOf(row)), true);
	}

	/**
	 * @param id - The element to focus once the page is rendered.
	 * @param onlyIfLost - Whether a person who is somewhere else by then stays there.
	 */
	private focus(id: string, onlyIfLost = false): void {
		// A late answer: the person has left the page, and Angular refuses to render for it.
		if (this.destroyed) return;
		afterNextRender(
			() => {
				if (onlyIfLost && document.activeElement !== document.body) return;
				this.host.nativeElement.querySelector<HTMLElement>(`#${id}`)?.focus();
			},
			{ injector: this.injector },
		);
	}

	private reason(code: ApiErrorCode): string {
		return projectsProblemText(code, (key, params) => this.i18n.translate(key, params));
	}

	private report(name: string, code: ApiErrorCode): void {
		this.notice.set(
			this.i18n.translate('projects.settings.refused', { name, reason: this.reason(code) }),
		);
	}
}

export type { Direction, Named };
export { NamedRows };
