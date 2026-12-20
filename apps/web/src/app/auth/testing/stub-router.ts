import type { EnvironmentProviders } from '@angular/core';
import { provideRouter } from '@angular/router';

/**
 * A router for the page stories: it matches every address and shows nothing, so navigating goes
 * nowhere, and links (the help link of the sign-in pages) still work.
 *
 * @returns A provider for `applicationConfig`.
 */
export function provideStubRouter(): EnvironmentProviders {
	return provideRouter([{ children: [], path: '**' }]);
}
