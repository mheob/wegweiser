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
import type { ApiErrorCode, MessageKey } from '@wegweiser/shared';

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

/** What the rows are called. Each text takes the `name` of its row. */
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

	public readonly newName = signal('');
	public readonly adding = signal(false);
	public readonly addProblem = signal<string | null>(null);
	/** A refusal that has no field of its own. */
	public readonly notice = signal<string | null>(null);
	public readonly status = signal<string | null>(null);

	/** The row the dialog was opened for, and its place then. */
	private asked: { readonly index: number; readonly row: Named } | null = null;
	private readonly doomedId = signal<string | null>(null);
	public readonly deleting = signal(false);
	public readonly deleteProblem = signal<string | null>(null);

	public readonly all = computed(() => this.setup.rows());
	public readonly archived = computed(() => this.setup.archived());
	/** The row the dialog asks about. */
	public readonly doomed = computed(
		() => this.all().find((row) => row.id === this.doomedId()) ?? null,
	);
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
				this.settleOrder();
				this.closeVanished();
			});
		});
	}

	public get adderId(): string {
		return this.setup.adderId();
	}

	public get texts(): RowTexts {
		return this.setup.texts;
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
		await this.inTurn(async () => {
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
		await this.inTurn(async () => {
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
		await this.inTurn(async () => {
			const result = await create();
			this.adding.set(false);
			if (result.ok) {
				// What was typed meanwhile stays.
				if (this.newName() === typed) this.newName.set('');
				this.status.set(this.i18n.translate(this.texts.added, { name }));
				return;
			}
			this.addProblem.set(this.reason(result.error));
			this.api.reload();
		});
	}

	public askDelete(row: Named): void {
		if (this.fixed()) return;
		this.deleteProblem.set(null);
		this.status.set(null);
		this.notice.set(null);
		this.asked = { index: this.all().findIndex(({ id }) => id === row.id), row };
		this.doomedId.set(row.id);
	}

	public dismiss(): void {
		this.doomedId.set(null);
	}

	/** @param send - Sends the deletion of the row the dialog asks about. */
	public async remove(send: (row: T) => Promise<ApiResult>): Promise<void> {
		const row = this.doomed();
		if (row === null || this.deleting()) return;
		this.deleting.set(true);
		this.deleteProblem.set(null);
		await this.inTurn(async () => {
			const result = await send(row);
			this.deleting.set(false);
			if (result.ok) {
				this.deleted(row);
				return;
			}
			// A row that is gone takes its dialog along.
			if (result.error === 'not_found') this.report(row.name, result.error);
			this.deleteProblem.set(this.reason(result.error));
			this.api.reload();
		});
	}

	/**
	 * Closes the dialog; the focus goes to the row after the deleted one, or before it.
	 *
	 * @param row - The deleted row, maybe still on screen.
	 */
	private deleted(row: Named): void {
		const rows = this.all();
		const index = rows.findIndex(({ id }) => id === row.id);
		const target = this.neighbor(
			rows.filter(({ id }) => id !== row.id),
			index,
		);
		this.doomedId.set(null);
		this.status.set(this.i18n.translate(this.texts.deleted, { name: row.name }));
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

	private draft(id: string): FieldDraft<string> {
		let draft = this.drafts.get(id);
		if (draft === undefined) {
			draft = new FieldDraft<string>((first, second) => first === second);
			this.drafts.set(id, draft);
		}
		return draft;
	}

	/** The first load after an agreed change of the order: the buttons work again. */
	private settleOrder(): void {
		const target = this.pending();
		if (!this.reorderAgreed || target === null) return;
		this.reorderAgreed = false;
		this.pending.set(null);
		this.focus(target, true);
	}

	/**
	 * Someone else deleted the row the dialog asks about: it closes, the page says so and the focus
	 * goes to the row now in its place.
	 */
	private closeVanished(): void {
		const { asked } = this;
		if (asked === null || this.doomedId() === null || this.doomed() !== null) return;
		if (this.deleting()) return;
		this.doomedId.set(null);
		this.report(asked.row.name, 'not_found');
		this.focus(this.neighbor(this.all(), asked.index));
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

export type { Direction, Named, RowTexts };
export { NamedRows };
