import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';

/**
 * An `ActivatedRoute` for the guide page in a story or a spec: it names the guide of the address.
 *
 * @param guide - The `guide` parameter, or `undefined` for none.
 * @returns A provider for `applicationConfig` or `TestBed`.
 */
export function provideGuideRoute(guide?: string): {
	provide: typeof ActivatedRoute;
	useValue: object;
} {
	return {
		provide: ActivatedRoute,
		useValue: { paramMap: of(convertToParamMap(guide === undefined ? {} : { guide })) },
	};
}
