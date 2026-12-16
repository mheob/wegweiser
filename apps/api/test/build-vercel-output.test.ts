import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import nodePath from 'node:path';

import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';

import {
	FUNCTION_NAME,
	functionConfig,
	functionRuntime,
	outputConfig,
	pnpmCommand,
	run,
	writeJson,
} from '#scripts/build-vercel-output';

const HEADERS = { 'X-Example': 'example' };
const { routes } = outputConfig(HEADERS);

/**
 * The pattern of a route, compiled the way Vercel reads it (PCRE, the same as JavaScript's for
 * these patterns).
 *
 * @param index - The position of the route.
 * @returns The pattern.
 */
function patternAt(index: number): RegExp {
	return new RegExp(routes[index]?.src ?? '(?!)', 'u');
}

const API_PATHS = ['/api', '/api/', '/api/health', '/api/nope', '/api/a/b'];
const WEB_PATHS = ['/', '/einstellungen', '/apix', '/main-ABC.js', '/x/api/health'];
const ALL_PATHS = [...API_PATHS, ...WEB_PATHS];

describe(outputConfig, () => {
	it('uses version 3 of the Build Output API', () => {
		expect(outputConfig(HEADERS).version).toBe(3);
	});

	it('has four routes', () => {
		expect(routes).toHaveLength(4);
	});

	it('first sets the headers on every path and lets routing continue', () => {
		expect(routes[0]).toMatchObject({ continue: true, headers: HEADERS });
		expect(ALL_PATHS.filter((path) => !patternAt(0).test(path))).toStrictEqual([]);
	});

	it('then serves the static files and the function by their own paths', () => {
		expect(routes[1]).toStrictEqual({ handle: 'filesystem' });
	});

	// Without `check`, a preview on 2026-12-16 answered `/api/health` with the web app's index.html.
	it('then sends /api and every path below it to the function, and stops there', () => {
		expect(routes[2]).toMatchObject({ check: true, dest: `/${FUNCTION_NAME}` });
		expect(API_PATHS.filter((path) => !patternAt(2).test(path))).toStrictEqual([]);
		expect(WEB_PATHS.filter((path) => patternAt(2).test(path))).toStrictEqual([]);
	});

	// Nest serves every route below the prefix `api`, so it must see `/api/health`, not `/api`.
	it('hands the function the path of the request, not the path of the function', () => {
		const transform = { args: '/$1', op: 'set', type: 'request.path' };

		expect(routes[2]?.transforms).toStrictEqual([transform]);
		expect(API_PATHS.map((path) => path.replace(patternAt(2), transform.args))).toStrictEqual(
			API_PATHS,
		);
	});

	it('finally sends every other path to the web app, whose router handles deep links', () => {
		expect(routes[3]).toMatchObject({ dest: '/index.html' });
		expect(WEB_PATHS.filter((path) => !patternAt(3).test(path))).toStrictEqual([]);
	});
});

describe(functionConfig, () => {
	it('runs dist/vercel.js with the Node launcher, without Vercel helpers, in Frankfurt', () => {
		expect(functionConfig('nodejs26.x')).toStrictEqual({
			handler: 'dist/vercel.js',
			launcherType: 'Nodejs',
			regions: ['fra1'],
			runtime: 'nodejs26.x',
			shouldAddHelpers: false,
			shouldAddSourcemapSupport: true,
		});
	});
});

describe(functionRuntime, () => {
	it.each([
		['^26.0.0', 'nodejs26.x'],
		['^26', 'nodejs26.x'],
		['26.x', 'nodejs26.x'],
		['>=24.1.0', 'nodejs24.x'],
	])('maps engines.node %s to %s', (engines, runtime) => {
		expect(functionRuntime(engines)).toBe(runtime);
	});

	it.each(['', '*', 'latest', '>=24 <27', '^24 || ^26'])('refuses %j', (engines) => {
		expect(() => functionRuntime(engines)).toThrow('engines.node');
	});

	it('takes the Node version of the repository', async () => {
		const text = await readFile(new URL('../../../package.json', import.meta.url), 'utf8');
		const manifest: unknown = JSON.parse(text);
		const { engines } = z.object({ engines: z.object({ node: z.string() }) }).parse(manifest);

		expect(functionRuntime(engines.node)).toBe('nodejs26.x');
	});
});

describe(pnpmCommand, () => {
	it('runs a native pnpm directly', () => {
		expect(pnpmCommand('/opt/pnpm/bin/pnpm.native', '/usr/bin/node')).toStrictEqual({
			args: [],
			command: '/opt/pnpm/bin/pnpm.native',
		});
	});

	it.each(['/opt/pnpm/bin/pnpm.cjs', '/opt/pnpm/bin/pnpm.mjs', '/opt/pnpm/bin/pnpm.js'])(
		'runs %s with Node',
		(execPath) => {
			expect(pnpmCommand(execPath, '/usr/bin/node')).toStrictEqual({
				args: [execPath],
				command: '/usr/bin/node',
			});
		},
	);

	it.each([undefined, ''])('refuses to run without pnpm (%j)', (execPath) => {
		expect(() => pnpmCommand(execPath, '/usr/bin/node')).toThrow('pnpm');
	});
});

describe(run, () => {
	it('waits for a command that succeeds', async () => {
		await expect(run(process.execPath, ['-e', ''])).resolves.toBeUndefined();
	});

	it('names the command when it fails', async () => {
		await expect(run(process.execPath, ['-e', 'process.exit(3)'])).rejects.toThrow(
			`${process.execPath} -e process.exit(3) failed`,
		);
	});
});

describe(writeJson, () => {
	it('writes tab-indented JSON with a final newline', async () => {
		const directory = await mkdtemp(nodePath.join(tmpdir(), 'wegweiser-json-'));
		try {
			const file = nodePath.join(directory, 'config.json');
			await writeJson(file, { a: [1] });

			await expect(readFile(file, 'utf8')).resolves.toBe('{\n\t"a": [\n\t\t1\n\t]\n}\n');
		} finally {
			await rm(directory, { force: true, recursive: true });
		}
	});
});
