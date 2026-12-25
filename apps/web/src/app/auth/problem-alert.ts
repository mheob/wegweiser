/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { ElementRef } from '@angular/core';
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	input,
	viewChild,
} from '@angular/core';

import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';

/**
 * An error as an alert with icon and word. The page moves the focus to it with `focus()` after it
 * rendered, so a keyboard or screen reader user lands on the message. In a dialog that only gets the
 * text as an input, `takesFocus` does that when the alert appears.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, TPipe],
	selector: 'app-problem-alert',
	styleUrl: './problem-alert.css',
	templateUrl: './problem-alert.html',
})
export class ProblemAlertComponent {
	public readonly takesFocus = input(false);
	public readonly text = input.required<string>();

	private readonly alert = viewChild.required<ElementRef<HTMLElement>>('alert');

	public constructor() {
		afterNextRender(() => {
			if (this.takesFocus()) this.focus();
		});
	}

	public focus(): void {
		this.alert().nativeElement.focus();
	}
}
