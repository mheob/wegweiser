import { signal } from '@angular/core';
import type { ApiErrorCode } from '@wegweiser/shared';

/** What the person set in a field that the loaded task may not show yet. */
interface Draft<T> {
	readonly value: T;
	readonly state: 'agreed' | 'editing' | 'refused' | 'sent';
	/** Loads since the server agreed that did not show it. */
	readonly arrivals: number;
}

/** Why the last save of a field did not work; `invalid` was never sent. */
type FieldProblem = ApiErrorCode | 'invalid';

/** The loads after which the server is believed over our own change. */
const MAX_ARRIVALS = 2;

/**
 * One field of a task that saves on its own. It shows what the person set until a load of the task
 * shows it too, so that neither an older load nor an earlier answer replaces it.
 */
export class FieldDraft<T> {
	private readonly draft = signal<Draft<T> | null>(null);
	/** The newest value that is on its way. */
	private sending: Draft<T> | null = null;
	/** The newest value the server agreed to that no load has shown yet. */
	private agreed: Draft<T> | null = null;
	private readonly trouble = signal<FieldProblem | null>(null);
	public readonly problem = this.trouble.asReadonly();

	private readonly keepsRefused: boolean;

	/**
	 * @param same - Whether two values are the same for the server.
	 * @param options - How the field behaves.
	 * @param options.keepsRefused - Whether a refused value stays, as typed text does; a choice goes
	 *   back to what the server has.
	 */
	public constructor(
		private readonly same: (first: T, second: T) => boolean,
		{ keepsRefused = true }: { readonly keepsRefused?: boolean } = {},
	) {
		this.keepsRefused = keepsRefused;
	}

	public shown(server: T): T {
		const draft = this.draft();
		return draft === null ? server : draft.value;
	}

	public edit(value: T): void {
		this.draft.set({ arrivals: 0, state: 'editing', value });
	}

	/** @returns What was typed and never sent. */
	public unsent(): { readonly value: T } | null {
		const draft = this.draft();
		return draft?.state === 'editing' ? draft : null;
	}

	/** @returns What is in the field and neither saved nor on its way: still being typed, or refused. */
	public kept(): { readonly value: T } | null {
		const draft = this.draft();
		return draft?.state === 'editing' || draft?.state === 'refused' ? draft : null;
	}

	/** @returns What was refused and is still in the field. */
	public rejected(): { readonly value: T; readonly code: ApiErrorCode } | null {
		const draft = this.draft();
		const code = this.trouble();
		if (draft?.state !== 'refused' || code === null || code === 'invalid') return null;
		return { code, value: draft.value };
	}

	/**
	 * Ends the typing: what has to go to the server is marked as on its way.
	 *
	 * @param server - The loaded value.
	 * @returns What to send, or `null` for nothing.
	 */
	public take(server: T): Draft<T> | null {
		const draft = this.draft();
		if (draft === null || draft.state === 'sent' || draft.state === 'agreed') return null;
		this.trouble.set(null);
		if (this.unchanged(draft.value, server)) return null;
		const sent: Draft<T> = { arrivals: 0, state: 'sent', value: draft.value };
		this.sending = sent;
		this.draft.set(sent);
		return sent;
	}

	/**
	 * @param value - What the person set.
	 * @param server - The loaded value.
	 * @returns Whether the server has or gets that value already; the field shows it then.
	 */
	private unchanged(value: T, server: T): boolean {
		const known = this.sending ?? this.agreed;
		if (!this.same(value, known === null ? server : known.value)) return false;
		this.draft.set(known);
		return true;
	}

	public succeeded(sent: Draft<T>): void {
		if (this.sending === sent) this.sending = null;
		this.agreed = { arrivals: 0, state: 'agreed', value: sent.value };
		if (this.draft() === sent) this.draft.set(this.agreed);
	}

	public refused(sent: Draft<T>, code: ApiErrorCode): void {
		if (this.sending === sent) this.sending = null;
		// The person has set something else meanwhile: that is what counts.
		if (this.draft() !== sent) return;
		this.trouble.set(code);
		this.draft.set(this.keepsRefused ? { ...sent, state: 'refused' } : this.agreed);
	}

	/** What was typed cannot be sent; it stays. */
	public invalid(): void {
		this.trouble.set('invalid');
		const draft = this.draft();
		if (draft === null) return;
		if (this.sending === draft) this.sending = null;
		this.draft.set({ ...draft, state: 'refused' });
	}

	/** Forgets what was typed or refused: the field shows what the server has or gets. */
	public drop(): void {
		this.trouble.set(null);
		this.draft.set(this.sending ?? this.agreed);
	}

	/**
	 * A choice of a list. Choosing what the server has or gets is no change: kept, it would later undo
	 * a change from elsewhere. After a save that no load has shown yet, the server has the saved
	 * value, not the loaded one.
	 *
	 * @param value - What was chosen.
	 * @param server - The loaded value.
	 */
	public choose(value: T, server: T): void {
		const known = this.sending ?? this.agreed;
		if (this.same(value, known === null ? server : known.value)) this.drop();
		else this.edit(value);
	}

	/**
	 * For a load that was asked after every save had its answer: it counts over what the server agreed
	 * to before. Typed and refused values stay.
	 */
	public outdate(): void {
		if (this.draft() === this.agreed) this.draft.set(null);
		this.agreed = null;
	}

	/** @param server - The value of a new load. */
	public loaded(server: T): void {
		const agreed = this.agreed;
		if (agreed === null) return;
		const arrivals = agreed.arrivals + 1;
		const over = this.same(agreed.value, server) || arrivals >= MAX_ARRIVALS;
		this.agreed = over ? null : { ...agreed, arrivals };
		if (this.draft() === agreed) this.draft.set(this.agreed);
	}
}

export type { Draft, FieldProblem };
