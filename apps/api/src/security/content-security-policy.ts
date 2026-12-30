function serialize(directives: Readonly<Record<string, readonly string[]>>): string {
	const parts: string[] = [];
	for (const [name, values] of Object.entries(directives))
		parts.push(`${name} ${values.join(' ')}`);
	return parts.join('; ');
}

/**
 * The Content Security Policy of the app, as directives. It does not depend on the request, so it is
 * part of `SECURITY_HEADERS` and Vercel's CDN sends it with the static files as well.
 *
 * - `style-src` keeps `'unsafe-inline'`: Angular inserts component styles at run time, and a static
 *   SPA has no nonce per response. Angular's security guide recommends this.
 * - `require-trusted-types-for` with `trusted-types angular angular#bundler ProseMirrorClipboard`:
 *   the browser refuses any string sink for scripts except through Angular's own policies and the one
 *   the text editor reads pasted HTML with (into a document of its own, then through its schema).
 * - `connect-src` names the one foreign address the app sends to: the browser uploads attachments
 *   straight to the Vercel Blob API (`BlobStorage`). Only that path, not all of `vercel.com`.
 *   Downloads come through the app.
 * - Left out on purpose: `upgrade-insecure-requests` (it breaks the Docker stack on
 *   `http://localhost`, and Vercel serves only HTTPS) and provider hosts (Better Auth's SSO start is
 *   a `fetch` followed by a top-level navigation, which needs neither `connect-src` nor
 *   `form-action` for Google or Microsoft).
 * - `img-src` has no `data:`: neither `bundle.css`, `tokens.css`, the fonts nor the icon sprite use a
 *   `data:` URL (the QR code is drawn by the template).
 *
 * The dev server repeats the serialized value as a report-only header in `apps/web/angular.json`;
 * `security-headers.test.ts` compares the two.
 */
export const CSP_DIRECTIVES: Readonly<Record<string, readonly string[]>> = {
	'base-uri': ["'self'"],
	'connect-src': ["'self'", 'https://vercel.com/api/blob/'],
	'default-src': ["'self'"],
	'font-src': ["'self'"],
	'form-action': ["'self'"],
	'frame-ancestors': ["'none'"],
	'img-src': ["'self'"],
	'object-src': ["'none'"],
	'require-trusted-types-for': ["'script'"],
	'script-src': ["'self'"],
	'style-src': ["'self'", "'unsafe-inline'"],
	'trusted-types': ['angular', 'angular#bundler', 'ProseMirrorClipboard'],
};

/** `CSP_DIRECTIVES` as the header value: `name value; name value`. */
export const CONTENT_SECURITY_POLICY: string = serialize(CSP_DIRECTIVES);

/**
 * The `Permissions-Policy` header: no camera, microphone, location or payment, and passkeys only
 * from the app's own origin.
 */
export const PERMISSIONS_POLICY =
	'camera=(), microphone=(), geolocation=(), payment=(), publickey-credentials-create=(self), publickey-credentials-get=(self)';
