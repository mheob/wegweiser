import { ActivatedRoute, convertToParamMap } from '@angular/router';

/**
 * An `ActivatedRoute` for the page stories, with the query the page was opened with.
 *
 * @param query - The query parameters, for example `{ fehler: 'sso' }`.
 * @returns A provider for `applicationConfig`.
 */
export function provideQuery(query: Readonly<Record<string, string>> = {}): {
	provide: typeof ActivatedRoute;
	useValue: object;
} {
	return {
		provide: ActivatedRoute,
		useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
	};
}
