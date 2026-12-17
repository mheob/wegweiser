import type { Signal } from '@angular/core';
import { signal } from '@angular/core';
import type { SsoProvider } from '@wegweiser/shared';

import { SsoOptions } from '#/auth/sso-options';

/**
 * A provider that puts the configured SSO providers into `SsoOptions` for a story or a spec, without
 * a request.
 *
 * @param providers - The providers the API would name.
 * @returns A provider for `applicationConfig` or `TestBed`.
 */
export function provideSsoOptions(providers: readonly SsoProvider[] = []): {
	provide: typeof SsoOptions;
	useValue: { readonly providers: Signal<readonly SsoProvider[]> };
} {
	return { provide: SsoOptions, useValue: { providers: signal(providers).asReadonly() } };
}
