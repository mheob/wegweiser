/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { ElementRef } from '@angular/core';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
	linkedSignal,
	viewChild,
} from '@angular/core';
import type { InvitationLinkResponse } from '@wegweiser/shared';
import { formatBerlinDate } from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';

/**
 * The link of an invitation, a reset or a reactivation, for the admin to pass on. The link is a
 * secret: the panel shows it and puts it on the clipboard on request, nothing else. The page moves the
 * focus here with `focus()` after the panel rendered.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, TPipe],
	selector: 'app-link-panel',
	styleUrl: './link-panel.css',
	templateUrl: './link-panel.html',
})
export class LinkPanelComponent {
	public readonly name = input.required<string>();
	public readonly result = input.required<InvitationLinkResponse>();

	private readonly i18n = inject(I18n);
	private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
	private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

	/** A new result starts without "Kopiert". */
	protected readonly copied = linkedSignal<InvitationLinkResponse, boolean>({
		computation: () => false,
		source: this.result,
	});
	/** The last day, in the language shown. */
	protected readonly expires = computed(() =>
		formatBerlinDate(new Date(this.result().expiresAt), this.i18n.locale()),
	);

	public focus(): void {
		this.panel().nativeElement.focus();
	}

	protected async copy(): Promise<void> {
		try {
			await navigator.clipboard.writeText(this.result().link);
			this.copied.set(true);
		} catch {
			// No clipboard (or refused): select the link, so the person can copy it by hand.
			this.copied.set(false);
			this.field().nativeElement.select();
		}
	}
}
