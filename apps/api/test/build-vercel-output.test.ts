import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import nodePath from 'node:path';

import { afterEach, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';

import { JOBS } from '#/jobs/job-registry';
import { SECURITY_HEADERS } from '#/security-headers';
import {
	FUNCTION_NAME,
	OUTPUT_LIMITS,
	type OutputLimits,
	checkLimits,
	checkOutput,
	functionConfig,
	functionRuntime,
	outputConfig,
	packageNameOf,
	pnpmCommand,
	run,
	writeConfigs,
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

	it('schedules exactly the registered jobs', () => {
		expect(outputConfig(HEADERS).crons).toStrictEqual(
			JOBS.map(({ name, schedule }) => ({ path: `/api/jobs/${name}`, schedule })),
		);
	});

	it('has five routes', () => {
		expect(routes).toHaveLength(5);
	});

	it('first sets the headers on every path and lets routing continue', () => {
		expect(routes[0]).toMatchObject({ continue: true, headers: HEADERS });
		expect(ALL_PATHS.filter((path) => !patternAt(0).test(path))).toStrictEqual([]);
	});

	it('carries the headers of SECURITY_HEADERS in the build', () => {
		expect(outputConfig(SECURITY_HEADERS).routes[0]).toMatchObject({
			continue: true,
			headers: SECURITY_HEADERS,
			src: '^/.*$',
		});
	});

	// Vercel's CDN must never store an API answer.
	it('then marks /api and every path below it as not cacheable and continues', () => {
		expect(routes[1]).toMatchObject({
			continue: true,
			headers: { 'Cache-Control': 'no-store' },
		});
		expect(API_PATHS.filter((path) => !patternAt(1).test(path))).toStrictEqual([]);
		expect(WEB_PATHS.filter((path) => patternAt(1).test(path))).toStrictEqual([]);
	});

	it('then serves the static files and the function by their own paths', () => {
		expect(routes[2]).toStrictEqual({ handle: 'filesystem' });
	});

	// Without `check`, a preview on 2026-12-16 answered `/api/health` with the web app's index.html.
	it('then sends /api and every path below it to the function, and stops there', () => {
		expect(routes[3]).toMatchObject({ check: true, dest: `/${FUNCTION_NAME}` });
		expect(API_PATHS.filter((path) => !patternAt(3).test(path))).toStrictEqual([]);
		expect(WEB_PATHS.filter((path) => patternAt(3).test(path))).toStrictEqual([]);
	});

	// Nest serves every route below the prefix `api`, so it must see `/api/health`, not `/api`.
	it('hands the function the path of the request, not the path of the function', () => {
		const transform = { args: '/$1', op: 'set', type: 'request.path' };

		expect(routes[3]?.transforms).toStrictEqual([transform]);
		expect(API_PATHS.map((path) => path.replace(patternAt(3), transform.args))).toStrictEqual(
			API_PATHS,
		);
	});

	it('finally sends every other path to the web app, whose router handles deep links', () => {
		expect(routes[4]).toMatchObject({ dest: '/index.html' });
		expect(WEB_PATHS.filter((path) => !patternAt(4).test(path))).toStrictEqual([]);
	});
});

describe(functionConfig, () => {
	it('runs dist/vercel.js with the Node launcher, without Vercel helpers, in Frankfurt', () => {
		expect(functionConfig('nodejs26.x')).toStrictEqual({
			handler: 'dist/vercel.js',
			launcherType: 'Nodejs',
			maxDuration: 300,
			regions: ['fra1'],
			runtime: 'nodejs26.x',
			shouldAddHelpers: false,
			shouldAddSourcemapSupport: true,
			supportsResponseStreaming: true,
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

/**
 * The path of a file or folder in the function.
 *
 * @param output - The output.
 * @param file - The path within the function.
 * @returns The full path.
 */
function inFunction(output: string, file: string): string {
	return nodePath.join(output, `functions/${FUNCTION_NAME}.func`, file);
}

/** Limits that a complete output from `completeOutput` meets. */
const LIMITS: OutputLimits = {
	devOnlyPackages: ['vitest'],
	maxEntries: 10,
	maxFunctionBytes: 100,
	runtimePackages: ['better-auth'],
};

/**
 * Installs a package into the function the way `pnpm deploy` does: a folder in
 * `node_modules/.pnpm`, named by the package (`/` becomes `+`), its version and its peers.
 *
 * @param output - The output.
 * @param storeName - The name of the folder in `node_modules/.pnpm`.
 */
async function addPackage(output: string, storeName: string): Promise<void> {
	const folder = inFunction(output, `node_modules/.pnpm/${storeName}/node_modules/x`);
	await mkdir(folder, { recursive: true });
	await writeFile(nodePath.join(folder, 'package.json'), '{}');
}

describe('the files of the output', () => {
	const config = functionConfig('nodejs26.x');
	const outputs: string[] = [];

	/**
	 * Creates a complete output, as the build leaves it, in a temporary folder.
	 *
	 * @returns The path of the output.
	 */
	async function completeOutput(): Promise<string> {
		const output = await mkdtemp(nodePath.join(tmpdir(), 'wegweiser-output-'));
		outputs.push(output);
		await mkdir(nodePath.join(output, 'static'));
		await writeFile(nodePath.join(output, 'static/index.html'), '');
		await mkdir(inFunction(output, 'dist'), { recursive: true });
		await writeFile(inFunction(output, config.handler), '');
		await mkdir(inFunction(output, 'node_modules/@wegweiser/shared/dist'), { recursive: true });
		await addPackage(output, 'better-auth@1.7.30');
		return output;
	}

	afterEach(async () => {
		await Promise.all(
			outputs.splice(0).map(async (output) => rm(output, { force: true, recursive: true })),
		);
	});

	it('writes the routes with SECURITY_HEADERS and the configuration of the function', async () => {
		const output = await completeOutput();
		await writeConfigs(output, config);
		const written: unknown = JSON.parse(
			await readFile(nodePath.join(output, 'config.json'), 'utf8'),
		);
		const vcConfig: unknown = JSON.parse(
			await readFile(inFunction(output, '.vc-config.json'), 'utf8'),
		);

		expect(written).toStrictEqual(outputConfig(SECURITY_HEADERS));
		expect(vcConfig).toStrictEqual(config);
	});

	it('accepts a complete output', async () => {
		const output = await completeOutput();

		await expect(checkOutput(output, config)).resolves.toBeUndefined();
	});

	it('refuses an output without the web app', async () => {
		const output = await completeOutput();
		await rm(nodePath.join(output, 'static/index.html'));

		await expect(checkOutput(output, config)).rejects.toThrow('index.html');
	});

	// The files come before the function in the routes, so they would answer `/api` instead of it.
	it.each([
		{ kind: 'folder', make: async (shadow: string) => mkdir(shadow) },
		{ kind: 'file', make: async (shadow: string) => writeFile(shadow, '') },
	] as const)('refuses a static $kind named like the function', async ({ make }) => {
		const output = await completeOutput();
		await make(nodePath.join(output, `static/${FUNCTION_NAME}`));

		await expect(checkOutput(output, config)).rejects.toThrow(`static/${FUNCTION_NAME}`);
	});

	it('refuses a function without its handler', async () => {
		const output = await completeOutput();
		await rm(inFunction(output, config.handler));

		await expect(checkOutput(output, config)).rejects.toThrow(config.handler);
	});

	it('refuses a function without the build of @wegweiser/shared', async () => {
		const output = await completeOutput();
		await rm(inFunction(output, 'node_modules/@wegweiser/shared/dist'), { recursive: true });

		await expect(checkOutput(output, config)).rejects.toThrow('@wegweiser/shared/dist');
	});

	it('measures the files and links of the output and the bytes of the function', async () => {
		const output = await completeOutput();
		await writeFile(inFunction(output, config.handler), 'x'.repeat(40));
		await writeFile(nodePath.join(output, 'static/index.html'), 'x'.repeat(500));

		// The web app, the handler and the package.json (`{}`) of better-auth.
		await expect(checkLimits(output, LIMITS)).resolves.toStrictEqual({
			entries: 3,
			functionBytes: 42,
		});
	});

	// Vercel counted 18,550 files of a function with about 17,700 regular files: links count too.
	it('counts a symbolic link as one entry of no bytes, without following it', async () => {
		const output = await completeOutput();
		await writeFile(inFunction(output, config.handler), 'x'.repeat(40));
		const before = await checkLimits(output, LIMITS);
		await symlink('../dist', inFunction(output, 'node_modules/dist'));

		await expect(checkLimits(output, LIMITS)).resolves.toStrictEqual({
			entries: before.entries + 1,
			functionBytes: before.functionBytes,
		});
	});

	it('accepts as many files and links as Vercel accepts, and refuses one more', async () => {
		const output = await completeOutput();
		const { entries } = await checkLimits(output, LIMITS);

		await expect(checkLimits(output, { ...LIMITS, maxEntries: entries })).resolves.toMatchObject({
			entries,
		});
		await expect(checkLimits(output, { ...LIMITS, maxEntries: entries - 1 })).rejects.toThrow(
			`${entries} files and links`,
		);
	});

	it('accepts a function as large as Vercel accepts, and refuses one byte more', async () => {
		const output = await completeOutput();
		const { functionBytes } = await checkLimits(output, LIMITS);

		await expect(
			checkLimits(output, { ...LIMITS, maxFunctionBytes: functionBytes }),
		).resolves.toMatchObject({ functionBytes });
		await expect(
			checkLimits(output, { ...LIMITS, maxFunctionBytes: functionBytes - 1 }),
		).rejects.toThrow(`${functionBytes} bytes`);
	});

	it.each(['vitest@5.1.2', 'vitest@5.1.2_@types+node@26.6.12_0123456789abcdef'])(
		'refuses a function with a test or build tool (%s)',
		async (storeName) => {
			const output = await completeOutput();
			await addPackage(output, storeName);

			await expect(checkLimits(output, LIMITS)).rejects.toThrow('vitest');
		},
	);

	it('reads the scope of a package from its folder', async () => {
		const output = await completeOutput();
		await addPackage(output, '@vitest+ui@5.1.2');

		await expect(
			checkLimits(output, { ...LIMITS, devOnlyPackages: ['@vitest/ui'] }),
		).rejects.toThrow('@vitest/ui');
	});

	it('accepts a package whose name only starts like a test tool', async () => {
		const output = await completeOutput();
		await addPackage(output, 'vitest-extra@1.0.0');

		await expect(checkLimits(output, LIMITS)).resolves.toMatchObject({ entries: 4 });
	});

	// The hoisted packages are links to the folders next to them, which the check reads.
	it("skips pnpm's own files and the hoisted packages in node_modules/.pnpm", async () => {
		const output = await completeOutput();
		const hoisted = inFunction(output, 'node_modules/.pnpm/node_modules/vitest');
		await mkdir(hoisted, { recursive: true });
		await writeFile(nodePath.join(hoisted, 'package.json'), '{}');
		await writeFile(inFunction(output, 'node_modules/.pnpm/lock.yaml'), '');

		await expect(checkLimits(output, LIMITS)).resolves.toMatchObject({ entries: 5 });
	});

	// The check reads `node_modules/.pnpm`. In another layout it would find nothing and pass.
	it('refuses a function in which it finds no packages', async () => {
		const output = await completeOutput();
		await rm(inFunction(output, 'node_modules/.pnpm'), { recursive: true });

		await expect(checkLimits(output, LIMITS)).rejects.toThrow('no packages');
	});

	it('refuses a function without a package the API needs', async () => {
		const output = await completeOutput();
		await addPackage(output, 'zod@4.6.7');
		await rm(inFunction(output, 'node_modules/.pnpm/better-auth@1.7.30'), { recursive: true });

		await expect(checkLimits(output, LIMITS)).rejects.toThrow('better-auth');
	});

	// Each override `<package>><peer>: "-"` removes a peer that only the tests and the tooling use.
	it('keeps out every peer that pnpm-workspace.yaml removes', async () => {
		const workspace = await readFile(
			new URL('../../../pnpm-workspace.yaml', import.meta.url),
			'utf8',
		);
		const removed = workspace
			.split('\n')
			.map((line) => /^ {2}[\w@/.-]+>(?<peer>[\w@/.-]+): "-"$/u.exec(line)?.groups?.peer)
			.filter((peer) => peer !== undefined);

		expect(removed.length).toBeGreaterThan(0);
		expect(OUTPUT_LIMITS.devOnlyPackages).toStrictEqual(expect.arrayContaining(removed));
	});

	it('names the API runtime packages it expects in every function', () => {
		expect(OUTPUT_LIMITS.runtimePackages).toContain('better-auth');
	});
});

describe(packageNameOf, () => {
	it.each([
		['vitest@5.1.2', 'vitest'],
		['vitest@5.1.2_@types+node@26.6.12_0123456789abcdef', 'vitest'],
		['@vitest+ui@5.1.2', '@vitest/ui'],
		['@types+pg@8.23.1', '@types/pg'],
	])('reads %s as %s', (storeName, name) => {
		expect(packageNameOf(storeName)).toBe(name);
	});

	it.each(['lock.yaml', 'node_modules'])("skips pnpm's own %s", (storeName) => {
		expect(packageNameOf(storeName)).toBeUndefined();
	});
});
