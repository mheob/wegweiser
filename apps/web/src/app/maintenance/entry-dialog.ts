/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	type ElementRef,
	inject,
	Injector,
	input,
	output,
	signal,
	viewChild,
} from '@angular/core';
import type { MessageKey } from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { TPipe } from '#/i18n/t-pipe';
import { ConfirmDialogComponent } from '#/projects/confirm-dialog';
import { isComposing } from '#/providers/composing';

const FIRST_FIELD = 'input:not([type="hidden"]), select, textarea';

/**
 * The frame of the small forms of an entry: a modal dialog that opens when it is created, with the
 * fields as its content. The one who holds the typed values says whether closing would lose any;
 * then it asks first. The page closes it by removing it after a success; a refusal comes back as
 * `problem` and the dialog stays open.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { '(keydown.escape)': 'escape($event)' },
	imports: [ConfirmDialogComponent, ProblemAlertComponent, TPipe],
	selector: 'app-entry-dialog',
	styleUrls: ['../providers/provider-dialog.css'],
	templateUrl: './entry-dialog.html',
})
class EntryDialogComponent {
	public readonly busy = input(false);
	/** Whether something typed would be lost. */
	public readonly changed = input(false);
	public readonly heading = input.required<string>();
	public readonly problem = input<MessageKey | null>(null);
	/** The text of a button that takes away what is stored; without it, there is none. */
	public readonly removeLabel = input<string | null>(null);
	public readonly submitLabel = input.required<string>();

	public readonly dismissed = output();
	public readonly removed = output();
	public readonly submitted = output();

	private readonly injector = inject(Injector);
	private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

	protected readonly asking = signal(false);
	private agreed = false;
	/** The person answered the question, or nothing would be lost. */
	private mayClose = false;

	public constructor() {
		afterNextRender(() => {
			this.open();
			// oxlint-disable-next-line unicorn/no-array-callback-reference -- not an array method
			const first = this.find(FIRST_FIELD);
			first?.focus();
		});
	}

	/** To the first field that was refused, once it is marked. */
	public focusInvalid(): void {
		afterNextRender(
			() => {
				this.find('[aria-invalid="true"]')?.focus();
			},
			{ injector: this.injector },
		);
	}

	protected submit(event: Event): void {
		event.preventDefault();
		if (!this.busy()) this.submitted.emit();
	}

	protected remove(): void {
		if (!this.busy()) this.removed.emit();
	}

	protected cancel(): void {
		if (this.busy()) return;
		if (this.changed()) this.asking.set(true);
		else this.close();
	}

	/**
	 * Escape in the form closes it as the button does; in the question above it closes that alone.
	 *
	 * @param event - The key press.
	 */
	protected escape(event: Event): void {
		const { target } = event;
		if (isComposing(event)) return;
		if (target instanceof Node && this.dialog().nativeElement.contains(target)) {
			this.closeRequest(event);
		}
	}

	/** @param event - Any other wish to close, such as the back gesture of a phone. */
	protected closeRequest(event: Event): void {
		event.preventDefault();
		this.cancel();
	}

	/** The dialog closed. When nobody agreed to that, it opens again with everything typed. */
	protected closed(): void {
		if (this.mayClose || (!this.busy() && !this.changed())) {
			this.dismissed.emit();
			return;
		}
		this.open();
		this.cancel();
	}

	protected agree(): void {
		this.agreed = true;
	}

	/** The question closed. Only now can the focus go back to the page. */
	protected answered(): void {
		this.asking.set(false);
		if (this.agreed) this.close();
		this.agreed = false;
	}

	private open(): void {
		const dialog = this.dialog().nativeElement;
		if (!dialog.open) dialog.showModal();
	}

	private close(): void {
		this.mayClose = true;
		this.dialog().nativeElement.close();
	}

	private find(selector: string): HTMLElement | null {
		return this.dialog().nativeElement.querySelector<HTMLElement>(selector);
	}
}

export { EntryDialogComponent };
