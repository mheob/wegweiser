import { InjectionToken } from '@angular/core';

/** Whether the browser can do passkeys. A token, so a story can switch it off. */
export const WEBAUTHN_SUPPORTED = new InjectionToken<boolean>('WEBAUTHN_SUPPORTED', {
	factory: () => typeof PublicKeyCredential !== 'undefined',
	providedIn: 'root',
});
