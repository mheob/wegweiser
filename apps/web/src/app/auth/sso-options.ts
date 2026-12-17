import { httpResource } from '@angular/common/http';
import { computed, Injectable } from '@angular/core';
import type { SsoProvider } from '@wegweiser/shared';
import { API_PATHS, authOptionsResponseSchema } from '@wegweiser/shared';

/**
 * The SSO providers the server has configured (`GET /api/auth-options`), loaded once. None while the
 * request runs and when it fails (network error, error status, or a body that does not match the
 * schema): the pages then simply show no Google or Microsoft buttons.
 */
@Injectable({ providedIn: 'root' })
export class SsoOptions {
	private readonly resource = httpResource(() => API_PATHS.authOptions, {
		parse: (body) => authOptionsResponseSchema.parse(body),
	});

	public readonly providers = computed<readonly SsoProvider[]>(() =>
		this.resource.hasValue() ? this.resource.value().sso : [],
	);
}
