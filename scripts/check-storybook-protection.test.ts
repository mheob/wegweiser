import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

import { checkStorybook, protectionError, requestStatus } from '#/check-storybook-protection';

const script = fileURLToPath(new URL('check-storybook-protection.ts', import.meta.url));
// Port 1 is reserved and closed on developer machines and CI runners: nothing answers there.
const silent = 'http://127.0.0.1:1/';

/**
 * Runs the script the way the Storybook workflow does.
 *
 * @param url - The URL to check.
 * @returns The exit code and what the script printed.
 */
async function runCheck(url: string): Promise<{ exitCode: number | null; stdout: string }> {
	const check = spawn(process.execPath, [script, url], { stdio: ['ignore', 'pipe', 'inherit'] });
	const [stdout] = await Promise.all([text(check.stdout), once(check, 'close')]);
	return { exitCode: check.exitCode, stdout };
}

describe(protectionError, () => {
	it('accepts 401, the answer to a JSON request behind Vercel Authentication', () => {
		expect(protectionError('401', '')).toBeUndefined();
	});

	it.each(['https://vercel.com/login?next=%2Fsso', 'https://vercel.com/sso-api?url=x'])(
		'accepts a 302 to %s, the sign-in',
		(redirectUrl) => {
			expect(protectionError('302', redirectUrl)).toBeUndefined();
		},
	);

	it.each([
		'',
		'https://storybook.example.org/sign-in',
		'http://vercel.com/login',
		'https://vercel.com.example.org/login',
		'https://notvercel.com/login',
		'not a url',
	])('rejects a 302 to %j', (redirectUrl) => {
		expect(protectionError('302', redirectUrl)).toContain('only to vercel.com');
	});

	it.each(['200', '000', '', '301', '403', '404', '500'])('rejects %j', (status) => {
		expect(protectionError(status, '')).toContain('expected 302 or 401');
	});
});

describe('against a local server', () => {
	// Answers `/<status>` with that status, like a protected (302, 401) or an open (200) Storybook.
	// A 302 goes to the sign-in at vercel.com; `/302-elsewhere` and `/302-bare` redirect elsewhere
	// and nowhere, like an unprotected app that merely redirects.
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Node's request and response are streams
	const server = createServer((request, response) => {
		const [name = ''] = request.url?.slice(1).split('?') ?? [];
		// `/302-bare` is a 302 too: the status is the part before the dash.
		const status = Number(name.split('-')[0]);
		const locations: Record<string, string> = {
			'302': 'https://vercel.com/login',
			'302-elsewhere': '/sign-in',
		};
		const location = locations[name];
		response.writeHead(status, location === undefined ? {} : { Location: location });
		response.end();
	});
	// Gets the port once the server listens.
	const origin = new URL('http://127.0.0.1');

	beforeAll(async () => {
		server.listen(0, '127.0.0.1');
		await once(server, 'listening');
		const address = server.address();
		assert.ok(typeof address === 'object' && address !== null);
		origin.port = String(address.port);
	});

	afterAll(() => {
		server.close();
	});

	describe(requestStatus, () => {
		it.each(['200', '302', '401'])('returns %s without following redirects', async (status) => {
			await expect(requestStatus(new URL(status, origin).href)).resolves.toMatchObject({ status });
		});

		it('returns the absolute URL a redirect points to', async () => {
			await expect(requestStatus(new URL('302', origin).href)).resolves.toStrictEqual({
				redirectUrl: 'https://vercel.com/login',
				status: '302',
			});
			await expect(requestStatus(new URL('302-elsewhere', origin).href)).resolves.toStrictEqual({
				redirectUrl: new URL('sign-in', origin).href,
				status: '302',
			});
		});

		it('returns 000 for an address that is not a URL', async () => {
			await expect(requestStatus('not a url')).resolves.toStrictEqual({
				redirectUrl: '',
				status: '000',
			});
		});

		it('returns 000 when nothing answers', async () => {
			await expect(requestStatus(silent)).resolves.toStrictEqual({
				redirectUrl: '',
				status: '000',
			});
		});
	});

	describe(checkStorybook, () => {
		it.each(['302', '401'])('passes when the Storybook answers %s', async (status) => {
			await expect(checkStorybook(new URL(status, origin).href)).resolves.toStrictEqual({
				message: `The Storybook asks for sign-in (${status}).`,
				ok: true,
			});
		});

		it('reports the error of an open Storybook', async () => {
			await expect(checkStorybook(new URL('200', origin).href)).resolves.toStrictEqual({
				message: `::error::${protectionError('200', '')}`,
				ok: false,
			});
		});

		it.each([undefined, '', 'not a url', 'ftp://storybook.example.org/'])(
			'rejects the argument %j before any request',
			async (argument) => {
				await expect(checkStorybook(argument)).resolves.toStrictEqual({
					message: '::error::Pass the Storybook URL (http or https) as the only argument.',
					ok: false,
				});
			},
		);
	});

	describe('node scripts/check-storybook-protection.ts', () => {
		it.each(['302', '401'])('passes when the Storybook answers %s', async (status) => {
			await expect(runCheck(new URL(status, origin).href)).resolves.toStrictEqual({
				exitCode: 0,
				stdout: `The Storybook asks for sign-in (${status}).\n`,
			});
		});

		it.each([
			['an open Storybook', '200'],
			['a redirect elsewhere', '301'],
			['a 302 to a page of its own', '302-elsewhere'],
			['a 302 without a location', '302-bare'],
		])('fails with an error annotation for %s', async (_answer, path) => {
			const { exitCode, stdout } = await runCheck(new URL(path, origin).href);

			expect(exitCode).toBe(1);
			expect(stdout).toMatch(/^::error::The Storybook answers /u);
		});

		it('fails when nothing answers', async () => {
			await expect(runCheck(silent)).resolves.toStrictEqual({
				exitCode: 1,
				stdout: `::error::${protectionError('000', '')}\n`,
			});
		});

		it.each(['', 'not a url', 'ftp://storybook.example.org/', 'file:///etc/passwd'])(
			'fails with an error annotation for the argument %j',
			async (argument) => {
				const { exitCode, stdout } = await runCheck(argument);

				expect(exitCode).toBe(1);
				expect(stdout).toMatch(/^::error::Pass the Storybook URL \(http or https\)/u);
			},
		);

		it('fails without an argument', async () => {
			const check = spawn(process.execPath, [script], { stdio: ['ignore', 'pipe', 'inherit'] });
			const [stdout] = await Promise.all([text(check.stdout), once(check, 'close')]);

			expect(check.exitCode).toBe(1);
			expect(stdout).toMatch(/^::error::Pass the Storybook URL/u);
		});
	});
});
