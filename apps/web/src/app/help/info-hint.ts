/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM events are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	ElementRef,
	inject,
	input,
	viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { findHint, type HintId, hintLabelKey, hintTextKey } from '@wegweiser/shared';

import { InfoHints } from '#/help/info-hints';
import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';

/**
 * The info-i hint: a button next to a page title or a field label that opens a popover with one to
 * three sentences and a link to the matching guide (`docs/agents/ui.md`, "The info popover"). The
 * texts come from the hint registry; put the component in a `wg-heading-row` beside the title or label.
 *
 * It opens by click, tap, Enter or Space and closes with Escape, the close button, a click outside or
 * the link. Focus returns to the button after Escape and the close button. Opening another hint closes
 * this one.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		'(document:click)': 'outside($event)',
		'(document:keydown.escape)': 'escape($event)',
	},
	imports: [IconComponent, RouterLink, TPipe],
	selector: 'app-info-hint',
	templateUrl: './info-hint.html',
})
export class InfoHint {
	public readonly hint = input.required<HintId>();

	private readonly hints = inject(InfoHints);
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('button');

	protected readonly popoverId = this.hints.newId();
	protected readonly open = computed(() => this.hints.openId() === this.popoverId);
	protected readonly guide = computed(() => findHint(this.hint())?.guide);
	protected readonly labelKey = computed(() => hintLabelKey(this.hint()));
	protected readonly textKey = computed(() => hintTextKey(this.hint()));

	protected toggle(): void {
		this.hints.openId.set(this.open() ? null : this.popoverId);
	}

	/** Closes and puts focus back on the button: the close button, and Escape. */
	protected close(): void {
		this.hints.openId.set(null);
		this.button().nativeElement.focus();
	}

	/** The link opens a page: close without moving focus, so the page keeps it. */
	protected leave(): void {
		this.hints.openId.set(null);
	}

	protected outside(event: Event): void {
		const target = event.target;
		if (this.open() && !(target instanceof Node && this.host.nativeElement.contains(target))) {
			this.hints.openId.set(null);
		}
	}

	protected escape(event: Event): void {
		if (!this.open()) return;
		// Keep a surrounding dialog open: Escape only closes the hint.
		event.preventDefault();
		this.close();
	}
}
