import { describe, expect, it } from 'vite-plus/test';

import { SECURITY_HEADERS } from '#/security-headers';

describe('the security headers', () => {
	// The app and Vercel's CDN send these; the other tests read them from the constant, so only this
	// test notices a changed value.
	it('pins the headers and their values', () => {
		expect(SECURITY_HEADERS).toStrictEqual({
			'Referrer-Policy': 'strict-origin-when-cross-origin',
			'X-Content-Type-Options': 'nosniff',
			'X-Frame-Options': 'DENY',
		});
	});
});
