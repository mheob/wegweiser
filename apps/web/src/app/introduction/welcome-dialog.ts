/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { ElementRef } from '@angular/core';
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output,
	signal,
	viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { type IntroStep, introStepTextKey, introStepTitleKey } from '@wegweiser/shared';

import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';
import { ICON_NAMES, type IconName } from '#/ui/icon-names';

/**
 * @param step - A step.
 * @returns Its icon, or the info icon for a name the design system does not have.
 */
function iconOf(step: IntroStep): IconName {
	return ICON_NAMES.find((name) => name === step.icon) ?? 'info';
}

/**
 * The welcome dialog: a few steps, one at a time, each with an icon tile, a title and a sentence. It
 * opens as a modal dialog when it is created and reports with `closed` once it is closed, whether by
 * "Fertig", "Überspringen", Escape or the link to a guide. The page removes it after `closed`.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, RouterLink, TPipe],
	selector: 'app-welcome-dialog',
	styleUrl: './welcome-dialog.css',
	templateUrl: './welcome-dialog.html',
})
export class WelcomeDialog {
	public readonly steps = input.required<readonly IntroStep[]>();

	public readonly closed = output();

	private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

	private reported = false;

	protected readonly index = signal(0);
	protected readonly current = computed(() => this.steps()[this.index()]);
	protected readonly progress = computed(() => ({
		current: this.index() + 1,
		total: this.steps().length,
	}));
	protected readonly first = computed(() => this.index() === 0);
	protected readonly last = computed(() => this.index() >= this.steps().length - 1);
	protected readonly iconOf = iconOf;
	protected readonly textKey = introStepTextKey;
	protected readonly titleKey = introStepTitleKey;

	public constructor() {
		afterNextRender(() => {
			const dialog = this.dialog().nativeElement;
			if (!dialog.open) dialog.showModal();
		});
	}

	protected back(): void {
		this.index.update((index) => Math.max(0, index - 1));
	}

	/** "Weiter", or "Fertig" on the last step. */
	protected forward(): void {
		if (this.last()) this.close();
		else this.index.update((index) => index + 1);
	}

	/**
	 * Closes the dialog and reports it at once: a link to a guide navigates away in the same moment and
	 * destroys the dialog before the browser fires `close`.
	 */
	protected close(): void {
		this.dialog().nativeElement.close();
		this.report();
	}

	/** Reports the close once, whether it came from a button, the link or Escape (the `close` event). */
	protected report(): void {
		if (this.reported) return;
		this.reported = true;
		this.closed.emit();
	}
}
