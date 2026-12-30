import { expect, test } from '#support/fixtures';
import { SIGNED_OUT } from '#support/stack';

// Pinned literals: `e2e` does not import the API's sources. They mirror `SECURITY_HEADERS` in
// `apps/api/src/security-headers.ts`, so a changed value fails here as well as in the API's pin test.
const SECURITY_HEADERS: Readonly<Record<string, string>> = {
	'Content-Security-Policy':
		"base-uri 'self'; connect-src 'self' https://vercel.com/api/blob/; default-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; img-src 'self'; object-src 'none'; require-trusted-types-for 'script'; script-src 'self'; style-src 'self' 'unsafe-inline'; trusted-types angular angular#bundler ProseMirrorClipboard",
	'Cross-Origin-Opener-Policy': 'same-origin',
	'Cross-Origin-Resource-Policy': 'same-origin',
	'Permissions-Policy':
		'camera=(), microphone=(), geolocation=(), payment=(), publickey-credentials-create=(self), publickey-credentials-get=(self)',
	'Referrer-Policy': 'strict-origin-when-cross-origin',
	'Strict-Transport-Security': 'max-age=63072000',
	'X-Content-Type-Options': 'nosniff',
	'X-Frame-Options': 'DENY',
	'X-Robots-Tag': 'noindex, nofollow',
};

const paths = ['/', '/robots.txt', '/api/health', '/api/nope'];

test.use({ storageState: SIGNED_OUT });

for (const path of paths) {
	test(`${path} carries every security header exactly once @smoke`, async ({ request }) => {
		const response = await request.get(path);
		const lines = response.headersArray();

		for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
			const sent = lines.filter((line) => line.name.toLowerCase() === name.toLowerCase());

			expect(sent, name).toHaveLength(1);
			expect(sent[0]?.value, name).toBe(value);
		}
	});
}

for (const path of ['/api/health', '/api/nope']) {
	test(`${path} is never cached @smoke`, async ({ request }) => {
		const response = await request.get(path);

		expect(response.headers()['cache-control']).toBe('no-store');
	});
}
