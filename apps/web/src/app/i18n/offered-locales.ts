import { InjectionToken } from '@angular/core';
import { OFFERED_LOCALES, type Locale } from '@wegweiser/shared';

/**
 * The languages people can choose. A story or spec provides another list to try the choice with
 * more than one language.
 */
const OFFERED_LOCALES_TOKEN = new InjectionToken<readonly Locale[]>('OFFERED_LOCALES', {
	factory: () => OFFERED_LOCALES,
	providedIn: 'root',
});

export { OFFERED_LOCALES_TOKEN };
