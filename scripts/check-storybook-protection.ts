// Checks that the Storybook asks for sign-in: the repository is public, the Storybook must not be.
// `.github/workflows/storybook.yml` runs it before and after every deploy:
// `node scripts/check-storybook-protection.ts <url>` exits with code 1 when the protection is off.
//
// Behind Vercel Authentication an anonymous request gets 302 (a browser-like request, redirected to
// the sign-in) or 401 (a JSON request); observed with curl on 2026-12-12, not documented by Vercel.
// Any other answer, 200 above all, means the protection is off or the URL is wrong.

import { spawn } from 'node:child_process';
import { text } from 'node:stream/consumers';

const SIGN_IN_STATUSES: ReadonlySet<string> = new Set(['302', '401']);

/**
 * Judges the answer to an anonymous request.
 *
 * @param status - The HTTP status as curl prints it: `000` when the request failed.
 * @returns The error to report, or `undefined` when the Storybook asks for sign-in.
 */
// A CLI script: the entry block at the end uses the functions, so the exports cannot come last.
// oxlint-disable-next-line import/exports-last
export function protectionError(status: string): string | undefined {
	if (SIGN_IN_STATUSES.has(status)) return undefined;
	return (
		`The Storybook answers ${status === '' ? 'nothing' : status} without sign-in, expected 302 or ` +
		'401. Turn on Vercel Authentication for wegweiser-storybook or fix STORYBOOK_URL.'
	);
}

/**
 * Requests the URL without signing in and without following redirects, as observed.
 *
 * @param url - The production URL of the Storybook.
 * @returns The HTTP status as curl prints it: `000` when nothing answers, empty without a URL.
 */
// oxlint-disable-next-line import/exports-last -- see above
export async function requestStatus(url: string): Promise<string> {
	const curl = spawn(
		'curl',
		['-s', '-o', '/dev/null', '-w', '%{http_code}', '--max-time', '30', url],
		{ stdio: ['ignore', 'pipe', 'ignore'] },
	);
	const status = await text(curl.stdout);
	return status.trim();
}

if (import.meta.main) {
	const status = await requestStatus(process.argv[2] ?? '');
	const error = protectionError(status);

	if (error === undefined) {
		console.log(`The Storybook asks for sign-in (${status}).`);
	} else {
		// A workflow command: GitHub shows it as an error annotation of the run.
		console.log(`::error::${error}`);
		process.exitCode = 1;
	}
}
