import { httpResource } from '@angular/common/http';
import { computed, Injectable } from '@angular/core';
import { API_PATHS, healthResponseSchema } from '@wegweiser/shared';

/**
 * The version of the running API, read once from the health check. It is `null` while the request is
 * running and when it fails (network error, error status such as the 503 of a degraded check, or a
 * body that does not match the schema), so the footer simply leaves the version out.
 */
@Injectable({ providedIn: 'root' })
export class AppVersion {
	private readonly health = httpResource(() => API_PATHS.health, {
		parse: (body) => healthResponseSchema.parse(body),
	});

	public readonly version = computed(() =>
		this.health.hasValue() ? this.health.value().version : null,
	);
}
