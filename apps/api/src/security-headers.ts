import type { Response } from 'express';

import { CONTENT_SECURITY_POLICY, PERMISSIONS_POLICY } from '#/security/content-security-policy';

/**
 * The security headers of every response: the app sets them (`configure-app.ts`, in the Docker image
 * and in the Vercel Function), and Vercel's CDN sends them with the web build (the routes of our
 * build output, `scripts/build-vercel-output.ts`). This is their one source, so both paths stay the
 * same. The values must not depend on the request, because the CDN sends them as they are. helmet
 * adds its other headers to the app's responses only. The Content Security Policy is part of it
 * (`security/content-security-policy.ts`); helmet's own is off.
 *
 * `Strict-Transport-Security` has neither `includeSubDomains` nor `preload`: the public site
 * `weg-ths.de` comes later, and the preload list covers every subdomain. Browsers ignore the header
 * over `http://localhost`, so the Docker stack is not affected.
 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
	'Content-Security-Policy': CONTENT_SECURITY_POLICY,
	'Cross-Origin-Opener-Policy': 'same-origin',
	'Cross-Origin-Resource-Policy': 'same-origin',
	'Permissions-Policy': PERMISSIONS_POLICY,
	'Referrer-Policy': 'strict-origin-when-cross-origin',
	'Strict-Transport-Security': 'max-age=63072000',
	'X-Content-Type-Options': 'nosniff',
	'X-Frame-Options': 'DENY',
	'X-Robots-Tag': 'noindex, nofollow',
};

/**
 * The headers of every response below `/api`, errors included: an API answer is never stored, by a
 * browser, a proxy or Vercel's CDN. The app sets them (`configure-app.ts`), and the routes of our
 * build output send them for the CDN (`scripts/build-vercel-output.ts`). Static files keep their
 * default caching.
 */
export const API_RESPONSE_HEADERS: Readonly<Record<string, string>> = {
	'Cache-Control': 'no-store',
};

/**
 * Express middleware that sets `SECURITY_HEADERS`.
 *
 * @param _request - Not read.
 * @param response - The response that gets the headers.
 * @param next - Continues with the next middleware.
 */
export function setSecurityHeaders(_request: unknown, response: Response, next: () => void): void {
	for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.setHeader(name, value);
	next();
}

/**
 * Express middleware that sets `API_RESPONSE_HEADERS`. Mount it on `/api`, before the routes.
 *
 * @param _request - Not read.
 * @param response - The response that gets the headers.
 * @param next - Continues with the next middleware.
 */
export function setApiResponseHeaders(
	_request: unknown,
	response: Response,
	next: () => void,
): void {
	for (const [name, value] of Object.entries(API_RESPONSE_HEADERS)) response.setHeader(name, value);
	next();
}
