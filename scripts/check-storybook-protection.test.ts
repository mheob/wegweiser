import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

import { protectionError, requestStatus } from '#/check-storybook-protection';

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
	it.each(['302', '401'])('accepts %s, the answers behind Vercel Authentication', (status) => {
		expect(protectionError(status)).toBeUndefined();
	});

	it.each(['200', '000', '', '301', '403', '404', '500'])('rejects %j', (status) => {
		expect(protectionError(status)).toContain('expected 302 or 401');
	});
});

describe('against a local server', () => {
	// Answers `/<status>` with that status, like a protected (302, 401) or an open (200) Storybook.
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Node's request and response are streams
	const server = createServer((request, response) => {
		const status = Number(request.url?.slice(1));
		response.writeHead(status, status === 302 ? { Location: '/sign-in' } : {});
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
			await expect(requestStatus(new URL(status, origin).href)).resolves.toBe(status);
		});

		it('returns 000 when nothing answers', async () => {
			await expect(requestStatus(silent)).resolves.toBe('000');
		});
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
		])('fails with an error annotation for %s', async (_answer, status) => {
			const { exitCode, stdout } = await runCheck(new URL(status, origin).href);

			expect(exitCode).toBe(1);
			expect(stdout).toBe(`::error::${protectionError(status)}\n`);
		});

		it('fails when nothing answers', async () => {
			await expect(runCheck(silent)).resolves.toStrictEqual({
				exitCode: 1,
				stdout: `::error::${protectionError('000')}\n`,
			});
		});

		it('fails without a URL', async () => {
			await expect(runCheck('')).resolves.toMatchObject({ exitCode: 1 });
		});
	});
});
