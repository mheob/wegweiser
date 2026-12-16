import type { Response } from 'express';

/**
 * The security headers of every response: the app sets them (`configure-app.ts`, in the Docker image
 * and in the Vercel Function), and Vercel's CDN sends them with the web build (the routes of our
 * build output, `scripts/build-vercel-output.ts`). This is their one source, so both paths stay the
 * same. The values must not depend on the request, because the CDN sends them as they are. helmet
 * adds its other headers to the app's responses only. The Content Security Policy arrives with the
 * web app's needs (stage 1b).
 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
	'Referrer-Policy': 'strict-origin-when-cross-origin',
	'X-Content-Type-Options': 'nosniff',
	'X-Frame-Options': 'DENY',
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
