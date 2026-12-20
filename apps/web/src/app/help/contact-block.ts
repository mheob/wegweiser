import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { ContactAddress } from '#/help/contact-address';
import { TPipe } from '#/i18n/t-pipe';

/** "Kontakt bei Problemen": the mail link, what helps, and the warning about secrets. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [TPipe],
	selector: 'app-contact-block',
	templateUrl: './contact-block.html',
})
export class ContactBlock {
	protected readonly contact = inject(ContactAddress);
}
