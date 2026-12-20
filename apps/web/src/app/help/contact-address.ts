import { httpResource } from '@angular/common/http';
import { computed, inject, Injectable } from '@angular/core';
import { API_PATHS, contactResponseSchema } from '@wegweiser/shared';

import { HelpAccess } from '#/help/help-access';

/**
 * The contact address for the help pages. Inside the app it comes with the identity of the WEG,
 * before the sign-in from the public contact route, which answers nothing else. Both answers carry
 * `contactEmail`; the parser keeps only that.
 */
@Injectable({ providedIn: 'root' })
export class ContactAddress {
	private readonly access = inject(HelpAccess);
	private readonly resource = httpResource(
		() => (this.access.member() ? API_PATHS.identity : API_PATHS.contact),
		{ parse: (body) => contactResponseSchema.parse(body) },
	);

	/** The address, or `null` while loading and when it could not be loaded. */
	public readonly email = computed(() =>
		this.resource.hasValue() ? this.resource.value().contactEmail : null,
	);
	/** Whether loading the address failed, so the page can say to ask in person. */
	public readonly failed = computed(() => this.resource.status() === 'error');
}
