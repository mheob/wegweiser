import { httpResource } from '@angular/common/http';
import { computed, Injectable } from '@angular/core';
import { API_PATHS, identityResponseSchema } from '@wegweiser/shared';

/**
 * The identity of the WEG (address, contact e-mail, logo alt text), loaded once from the API. It is
 * `null` while the request is running and when it fails (network error, error status, or a body that
 * does not match the schema), so the shell and the logo simply leave it out.
 */
@Injectable({ providedIn: 'root' })
export class WegIdentity {
	private readonly resource = httpResource(() => API_PATHS.identity, {
		parse: (body) => identityResponseSchema.parse(body),
	});

	public readonly identity = computed(() =>
		this.resource.hasValue() ? this.resource.value() : null,
	);
}
