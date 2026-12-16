// Checks that the Storybook asks for sign-in: the repository is public, the Storybook must not be.
// `.github/workflows/storybook.yml` runs it before and after every deploy:
// `node scripts/check-storybook-protection.ts <url>` exits with code 1 when the protection is off.
//
// Behind Vercel Authentication an anonymous request gets 302 (a browser-like request, redirected to
// the sign-in) or 401 (a JSON request); observed with curl on 2026-12-12, not documented by Vercel.
// A 302 counts only when it leads to vercel.com (the sign-in): an unprotected app may redirect too.
// Any other answer, 200 above all, means the protection is off or the URL is wrong.

import { spawn } from 'node:child_process';
import { text } from 'node:stream/consumers';

const SIGN_IN_HOST = 'vercel.com';

/**
 * Whether a redirect leads to the Vercel sign-in: HTTPS, on vercel.com or one of its subdomains.
 *
 * @param redirectUrl - The absolute URL of the redirect, empty without one.
 * @returns True for the sign-in.
 */
function isSignIn(redirectUrl: string): boolean {
	const url = URL.parse(redirectUrl);
	return (
		url?.protocol === 'https:' &&
		(url.hostname === SIGN_IN_HOST || url.hostname.endsWith(`.${SIGN_IN_HOST}`))
	);
}

/**
 * Judges the answer to an anonymous request.
 *
 * @param status - The HTTP status as curl prints it: `000` when the request failed.
 * @param redirectUrl - The absolute URL the answer redirects to, empty without a redirect.
 * @returns The error to report, or `undefined` when the Storybook asks for sign-in.
 */
// A CLI script: the entry block at the end uses the functions, so the exports cannot come last.
// oxlint-disable-next-line import/exports-last
export function protectionError(status: string, redirectUrl: string): string | undefined {
	if (status === '401' || (status === '302' && isSignIn(redirectUrl))) return undefined;
	if (status === '302') {
		return (
			`The Storybook answers 302 with a redirect to ${redirectUrl === '' ? 'nowhere' : redirectUrl}, ` +
			`expected a redirect only to ${SIGN_IN_HOST} (the sign-in). Turn on Vercel Authentication ` +
			'for wegweiser-storybook or fix STORYBOOK_URL.'
		);
	}
	return (
		`The Storybook answers ${status === '' ? 'nothing' : status} without sign-in, expected 302 or ` +
		'401. Turn on Vercel Authentication for wegweiser-storybook or fix STORYBOOK_URL.'
	);
}

/**
 * Requests the URL without signing in and without following redirects, as observed.
 *
 * @param url - The production URL of the Storybook.
 * @returns The HTTP status as curl prints it (`000` when nothing answers, empty without a URL) and
 *   the absolute URL of the redirect, empty without one.
 */
// oxlint-disable-next-line import/exports-last -- see above
export async function requestStatus(url: string): Promise<{ redirectUrl: string; status: string }> {
	const curl = spawn(
		'curl',
		['-s', '-o', '/dev/null', '-w', '%{http_code} %{redirect_url}', '--max-time', '30', url],
		{ stdio: ['ignore', 'pipe', 'ignore'] },
	);
	const output = await text(curl.stdout);
	const [status = '', redirectUrl = ''] = output.trim().split(' ');
	return { redirectUrl, status };
}

if (import.meta.main) {
	const { redirectUrl, status } = await requestStatus(process.argv[2] ?? '');
	const error = protectionError(status, redirectUrl);

	if (error === undefined) {
		console.log(`The Storybook asks for sign-in (${status}).`);
	} else {
		// A workflow command: GitHub shows it as an error annotation of the run.
		console.log(`::error::${error}`);
		process.exitCode = 1;
	}
}
