/**
 * Accepts a path inside the app as redirect target and refuses everything else (other hosts,
 * protocol-relative URLs, backslash tricks), so the sign-in page is no open redirect.
 *
 * @param raw - The `ziel` query parameter, or `null` when absent.
 * @returns `raw` when it is a path of this app, else `/`.
 */
export function safeRedirectTarget(raw: string | null): string {
	if (raw === null || !raw.startsWith('/')) return '/';
	if (raw.startsWith('//') || raw.startsWith('/\\')) return '/';
	return raw;
}
