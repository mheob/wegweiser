import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	type ElementRef,
	inject,
	viewChild,
} from '@angular/core';

import { SignOut } from '#/auth/sign-out';
import { TPipe } from '#/i18n/t-pipe';

/** Asks whether to sign out although files are still being uploaded. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [TPipe],
	selector: 'app-sign-out-dialog',
	templateUrl: './sign-out-dialog.html',
})
export class SignOutDialog {
	protected readonly service = inject(SignOut);
	private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

	public constructor() {
		afterNextRender(() => {
			this.dialog().nativeElement.showModal();
		});
		// The session may end meanwhile: the next person is not asked.
		inject(DestroyRef).onDestroy(() => {
			this.service.dismiss();
		});
	}

	/** Closed first, so that the focus returns to the button that opened it. */
	protected stay(): void {
		this.dialog().nativeElement.close();
		this.service.dismiss();
	}

	protected async leave(): Promise<void> {
		this.dialog().nativeElement.close();
		await this.service.confirm();
	}
}
