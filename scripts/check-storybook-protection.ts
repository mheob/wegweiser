// Checks that the Storybook asks for sign-in: the repository is public, the Storybook must not be.
// `.github/workflows/storybook.yml` runs it before and after every deploy:
// `node scripts/check-storybook-protection.ts <url>` exits with code 1 when the protection is off.
//
// Behind Vercel Authentication an anonymous request gets 302 (a browser-like request, redirected to
// the sign-in) or 401 (a JSON request); observed on 2026-12-12, not documented by Vercel.
// A 302 counts only when it leads to vercel.com (the sign-in): an unprotected app may redirect too.
// Any other answer, 200 above all, means the protection is off or the URL is wrong.

const SIGN_IN_HOST = 'vercel.com';
const REQUEST_TIMEOUT_MS = 30_000;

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
 * @param status - The HTTP status: `000` when the request failed.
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
 * @returns The HTTP status (`000` when nothing answers or the address is no URL) and the absolute
 *   URL of the redirect, empty without one.
 */
// oxlint-disable-next-line import/exports-last -- see above
export async function requestStatus(url: string): Promise<{ redirectUrl: string; status: string }> {
	try {
		const response = await fetch(url, {
			redirect: 'manual',
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		const location = response.headers.get('location');
		return {
			redirectUrl: location === null ? '' : (URL.parse(location, url)?.href ?? ''),
			status: String(response.status),
		};
	} catch {
		return { redirectUrl: '', status: '000' };
	}
}

/**
 * Checks the command line argument: an absolute http or https URL.
 *
 * @param argument - The first command line argument.
 * @returns The URL, or `undefined` when the argument is missing or no web address.
 */
// oxlint-disable-next-line import/exports-last -- see above
export function parseStorybookUrl(argument: string | undefined): URL | undefined {
	const url = URL.parse(argument ?? '');
	return url?.protocol === 'https:' || url?.protocol === 'http:' ? url : undefined;
}

/**
 * Runs the whole check.
 *
 * @param argument - The first command line argument: the URL of the Storybook.
 * @returns What to print (an error annotation, a workflow command, when it fails) and whether the
 *   Storybook asks for sign-in.
 */
// oxlint-disable-next-line import/exports-last -- see above
export async function checkStorybook(
	argument: string | undefined,
): Promise<{ message: string; ok: boolean }> {
	const url = parseStorybookUrl(argument);
	if (url === undefined) {
		return {
			message: '::error::Pass the Storybook URL (http or https) as the only argument.',
			ok: false,
		};
	}

	const { redirectUrl, status } = await requestStatus(url.href);
	const error = protectionError(status, redirectUrl);
	return error === undefined
		? { message: `The Storybook asks for sign-in (${status}).`, ok: true }
		: // A workflow command: GitHub shows it as an error annotation of the run.
			{ message: `::error::${error}`, ok: false };
}

if (import.meta.main) {
	const { message, ok } = await checkStorybook(process.argv[2]);
	console.log(message);
	if (!ok) process.exitCode = 1;
}
