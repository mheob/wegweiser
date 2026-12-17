/* oxlint-disable typescript/prefer-readonly-parameter-types -- Angular's ParamMap is a mutable interface */
import type { ParamMap } from '@angular/router';

// The marks of the page the browser returns to from Google or Microsoft. `AuthActions` puts them into
// the callback URLs; Better Auth appends its own `error=<code>` after a failure, which the pages do not
// read: the server logs it.

/** The query parameter after a linked account: `?verknuepft=1`. */
export const SSO_LINKED_PARAM = 'verknuepft';

/** The query after a failed sign-in or link: `?fehler=sso`. */
export const SSO_FAILED_QUERY = 'fehler=sso';

/**
 * @param query - The query of the page.
 * @returns Whether the browser comes back from a linked account.
 */
export function returnedLinked(query: ParamMap): boolean {
	return query.has(SSO_LINKED_PARAM);
}

/**
 * @param query - The query of the page.
 * @returns Whether the browser comes back from a failed sign-in or link.
 */
export function returnedFailed(query: ParamMap): boolean {
	return query.get('fehler') === 'sso';
}
