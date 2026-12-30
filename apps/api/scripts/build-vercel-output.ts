// Writes the delivery on Vercel as a Build Output (API v3) to `.vercel/output/` at the repository
// root, for `vercel deploy --prebuilt`. Vercel builds nothing itself. Run it after the workspace
// build (`pnpm run build`): `pnpm --filter @wegweiser/api run build:vercel`.
//
// - `static/`: the web build, which Vercel's CDN serves.
// - `functions/api.func/`: the API as one Vercel Function: the production install of this package
//   (`pnpm deploy`, as in the Dockerfile) with `dist/vercel.js` as its entry.
// - `config.json`: the scheduled jobs (`crons`, only in production) and the routes. Every response gets `SECURITY_HEADERS`, and `/api` and below also get
//   `API_RESPONSE_HEADERS` (never cached); files and the function answer by their own paths; `/api` and below go to the function; every other path gets the web app.
//
// Then it checks the output: no test or build tool in the function, and the limits of Vercel
// (`checkLimits`).

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, cp, lstat, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { z } from 'zod';

import { JOBS } from '#/jobs/job-registry';
import { API_RESPONSE_HEADERS, SECURITY_HEADERS } from '#/security-headers';

/** The name of the API's function, and with it the path that reaches it: `/api`. */
const FUNCTION_NAME = 'api';

/** What the output may hold, checked by `checkLimits`. */
interface OutputLimits {
	/** Packages that only the tests and the build use: none of them may be in the function. */
	readonly devOnlyPackages: readonly string[];
	/** The most files and symbolic links in the whole output, which Vercel counts per deployment. */
	readonly maxEntries: number;
	/** The most bytes of the function's files, unzipped. */
	readonly maxFunctionBytes: number;
	/**
	 * Packages the API always needs at run time. When one is missing, the check reads the wrong
	 * layout (another `nodeLinker`, no `node_modules/.pnpm`) and would find no tool either.
	 */
	readonly runtimePackages: readonly string[];
}

/**
 * The limits of a deployment on Vercel. `vercel deploy --prebuilt` refused a function with 336 MB
 * and about 17,700 files ("`files` should NOT have more than 15000 items, received 18550"): optional
 * peers of Better Auth had brought Vitest, Playwright and Sass into the production install (see the
 * overrides in `pnpm-workspace.yaml`). A function may hold at most 250 MB unzipped.
 */
const OUTPUT_LIMITS: OutputLimits = {
	devOnlyPackages: [
		'@electric-sql/pglite',
		'@playwright/test',
		'@testing-library/dom',
		'@vitest/browser',
		'@vitest/ui',
		'@voidzero-dev/vite-plus-core',
		'drizzle-kit',
		'jsdom',
		'playwright',
		'playwright-core',
		'react',
		'react-dom',
		'sass',
		'sass-embedded',
		'typescript',
		'vite-plus',
		'vitest',
	],
	maxEntries: 15_000,
	maxFunctionBytes: 250_000_000,
	runtimePackages: ['better-auth'],
};

/** A route of the Build Output API v3 (only the fields used here). */
interface Route {
	readonly check?: boolean;
	readonly continue?: boolean;
	readonly dest?: string;
	readonly handle?: 'filesystem';
	readonly headers?: Readonly<Record<string, string>>;
	readonly src?: string;
	readonly transforms?: readonly {
		readonly args: string;
		readonly op: 'set';
		readonly type: 'request.path';
	}[];
}

/** The configuration of a Vercel Function, `.vc-config.json` (only the fields used here). */
interface FunctionConfig {
	readonly handler: string;
	readonly launcherType: 'Nodejs';
	/** Seconds. */
	readonly maxDuration: number;
	readonly regions: readonly string[];
	readonly runtime: string;
	readonly shouldAddHelpers: boolean;
	readonly shouldAddSourcemapSupport: boolean;
	readonly supportsResponseStreaming: boolean;
}

/**
 * The scheduled jobs and the routes of the Build Output, the routes in the order Vercel applies them.
 *
 * @param headers - The headers of every response, `SECURITY_HEADERS` in the build.
 * @returns The content of `config.json`.
 */
function outputConfig(headers: Readonly<Record<string, string>>): {
	readonly crons: readonly { readonly path: string; readonly schedule: string }[];
	readonly routes: readonly Route[];
	readonly version: 3;
} {
	return {
		crons: JOBS.map(({ name, schedule }) => ({ path: `/api/jobs/${name}`, schedule })),
		routes: [
			{ continue: true, headers, src: '^/.*$' },
			// The CDN never stores an API answer (the app sends the same header itself).
			{ continue: true, headers: API_RESPONSE_HEADERS, src: '^/api(?:/.*)?$' },
			{ handle: 'filesystem' },
			// The function answers at `/api`. Without the transform it would get that path, but Nest serves
			// its routes below the prefix `api` and needs the path of the request. `check` makes Vercel
			// look up the destination at once: without it, a preview on 2026-12-16 answered `/api/health`
			// with the web app's `index.html` (the SPA fallback below).
			{
				check: true,
				dest: `/${FUNCTION_NAME}`,
				src: '^/(api(?:/.*)?)$',
				transforms: [{ args: '/$1', op: 'set', type: 'request.path' }],
			},
			{ dest: '/index.html', src: '^/.*$' },
		],
		version: 3,
	};
}

/**
 * The configuration of the API's function.
 *
 * @param runtime - The Node runtime, from `functionRuntime`.
 * @returns The content of `.vc-config.json`. `shouldAddHelpers` is off: Express parses the request
 *   itself. `supportsResponseStreaming` lets a download of 25 MB through, which is more than Vercel
 *   takes in one piece. `maxDuration` is five minutes, because a slow line needs minutes for it.
 */
function functionConfig(runtime: string): FunctionConfig {
	return {
		handler: 'dist/vercel.js',
		launcherType: 'Nodejs',
		maxDuration: 300,
		regions: ['fra1'],
		runtime,
		shouldAddHelpers: false,
		shouldAddSourcemapSupport: true,
		supportsResponseStreaming: true,
	};
}

/**
 * The Vercel runtime for the repository's Node version.
 *
 * @param engines - `engines.node` of the root `package.json`, such as `^26.0.0`.
 * @returns The runtime, such as `nodejs26.x`.
 * @throws {Error} When the range does not name one major version.
 */
function functionRuntime(engines: string): string {
	const major = /^(?:\^|~|>=)?(?<major>\d+)(?:\.(?:\d+|x)){0,2}$/u.exec(engines)?.groups?.major;
	if (major === undefined) {
		throw new Error(`engines.node must name one major version of Node, not "${engines}"`);
	}
	return `nodejs${major}.x`;
}

/**
 * How to start the pnpm that runs this script.
 *
 * @param execPath - `npm_execpath`, which pnpm sets for the scripts it runs.
 * @param nodePath - The running Node.
 * @returns The command and its first arguments.
 * @throws {Error} When pnpm did not start the script.
 */
function pnpmCommand(
	execPath: string | undefined,
	nodePath: string,
): { readonly args: readonly string[]; readonly command: string } {
	if (execPath === undefined || execPath === '') {
		throw new Error('Run this script with pnpm: pnpm --filter @wegweiser/api run build:vercel');
	}
	return /\.[cm]?js$/u.test(execPath)
		? { args: [execPath], command: nodePath }
		: { args: [], command: execPath };
}

/**
 * Runs a command and waits for it.
 *
 * @param command - The program.
 * @param args - Its arguments.
 * @throws {Error} When it fails.
 */
async function run(command: string, args: readonly string[]): Promise<void> {
	const child = spawn(command, args, { stdio: 'inherit' });
	await once(child, 'close');
	if (child.exitCode !== 0) throw new Error(`${command} ${args.join(' ')} failed`);
}

/**
 * Writes a JSON file the way the repository formats JSON.
 *
 * @param file - The path of the file.
 * @param value - The content.
 */
async function writeJson(file: string, value: unknown): Promise<void> {
	await writeFile(file, `${JSON.stringify(value, undefined, '\t')}\n`);
}

/**
 * The folder of the API's function in the output.
 *
 * @param output - The path of `.vercel/output`.
 * @returns The path of `functions/api.func`.
 */
function functionDirOf(output: string): string {
	return path.join(output, `functions/${FUNCTION_NAME}.func`);
}

/**
 * Writes the configuration files: `config.json` with the routes and `SECURITY_HEADERS`, and the
 * function's `.vc-config.json`.
 *
 * @param output - The path of `.vercel/output`, with the function's folder in it.
 * @param config - The configuration of the function, from `functionConfig`.
 */
async function writeConfigs(output: string, config: FunctionConfig): Promise<void> {
	await writeJson(path.join(output, 'config.json'), outputConfig(SECURITY_HEADERS));
	await writeJson(path.join(functionDirOf(output), '.vc-config.json'), config);
}

/**
 * Checks the parts of the output that Vercel would only miss after the deploy.
 *
 * @param output - The path of `.vercel/output`.
 * @param config - The configuration of the function, from `functionConfig`.
 * @throws {Error} When the web app, the function's handler or the build of `@wegweiser/shared` is
 *   missing, or when a static file would answer `/api` instead of the function.
 */
async function checkOutput(output: string, config: FunctionConfig): Promise<void> {
	const functionDir = functionDirOf(output);
	await access(path.join(output, 'static/index.html'));
	// The files come before the function in the routes (`handle: filesystem`).
	const staticFiles = await readdir(path.join(output, 'static'));
	if (staticFiles.includes(FUNCTION_NAME)) {
		throw new Error(
			`static/${FUNCTION_NAME} would answer /${FUNCTION_NAME} instead of the function`,
		);
	}
	await access(path.join(functionDir, config.handler));
	// `pnpm deploy` copies the workspace package as it is; its `dist` comes from `pnpm run build`.
	await access(path.join(functionDir, 'node_modules/@wegweiser/shared/dist'));
}

/** A file or a symbolic link of the output. */
interface Entry {
	readonly isLink: boolean;
	readonly path: string;
}

/**
 * Lists the files and symbolic links below a folder. Unlike `readdir` with `recursive`, it does not
 * descend into a linked folder: `pnpm deploy` links every package, and Vercel counts a link once.
 *
 * @param directory - The folder.
 * @returns The files and links, at any depth.
 */
async function listEntries(directory: string): Promise<Entry[]> {
	const folders: string[] = [];
	const entries: Entry[] = [];
	for (const dirent of await readdir(directory, { withFileTypes: true })) {
		const file = path.join(directory, dirent.name);
		if (dirent.isDirectory()) folders.push(file);
		else if (dirent.isFile() || dirent.isSymbolicLink()) {
			entries.push({ isLink: dirent.isSymbolicLink(), path: file });
		}
	}
	const nested = await Promise.all(folders.map(async (folder) => listEntries(folder)));
	return [...entries, ...nested.flat()];
}

/**
 * The name of a package from the name of its folder in `node_modules/.pnpm`.
 *
 * @param storeName - Such as `vitest@5.1.2_@types+node@26.6.12_…` or `@vitest+ui@5.1.2`.
 * @returns The name, such as `vitest` or `@vitest/ui`; `undefined` for pnpm's own files and
 *   folders (`lock.yaml`, `node_modules` with the hoisted packages).
 */
function packageNameOf(storeName: string): string | undefined {
	return /^(?<name>@?[^@]+)@/u.exec(storeName)?.groups?.name.replace('+', '/');
}

/**
 * The packages that `pnpm deploy` installed into the function.
 *
 * @param entries - The files and links of the output, from `listEntries`.
 * @param functionDir - The function's folder.
 * @returns The names of the packages in the function's `node_modules/.pnpm`, each once.
 */
function packagesIn(entries: readonly Entry[], functionDir: string): string[] {
	const storeDir = path.join(functionDir, 'node_modules/.pnpm');
	const names = entries
		.filter((entry) => entry.path.startsWith(storeDir + path.sep))
		.map((entry) => packageNameOf(path.relative(storeDir, entry.path).split(path.sep)[0] ?? ''))
		.filter((name) => name !== undefined);
	return [...new Set(names)];
}

/**
 * Checks which packages the function holds.
 *
 * @param installed - The packages of the function, from `packagesIn`.
 * @param limits - The limits, `OUTPUT_LIMITS` in the build.
 * @throws {Error} When it holds no package at all or misses one of `runtimePackages` (the check
 *   would be blind), or when it holds one of `devOnlyPackages`.
 */
function checkPackages(installed: readonly string[], limits: OutputLimits): void {
	if (installed.length === 0) {
		throw new Error(
			"Found no packages in the function's node_modules/.pnpm: the check cannot see the install.",
		);
	}
	const missing = limits.runtimePackages.filter((name) => !installed.includes(name));
	if (missing.length > 0) {
		throw new Error(
			`The function lacks ${missing.join(', ')}, which the API needs: the check reads the wrong layout.`,
		);
	}
	const devOnly = limits.devOnlyPackages.filter((name) => installed.includes(name));
	if (devOnly.length > 0) {
		throw new Error(
			`The function holds test or build tools: ${devOnly.join(', ')}. Keep them out of the production install (the overrides in pnpm-workspace.yaml).`,
		);
	}
}

/**
 * The size of the function, unzipped.
 *
 * @param entries - The files and links of the output, from `listEntries`.
 * @param functionDir - The function's folder.
 * @returns The bytes of the function's files; a link counts as nothing, its target counts once.
 */
async function bytesOf(entries: readonly Entry[], functionDir: string): Promise<number> {
	const sizes = await Promise.all(
		entries
			.filter((entry) => !entry.isLink && entry.path.startsWith(functionDir + path.sep))
			.map(async (entry) => {
				const stats = await lstat(entry.path);
				return stats.size;
			}),
	);
	return sizes.reduce((sum, size) => sum + size, 0);
}

/**
 * Checks the output against what Vercel accepts, so that a deploy fails here, before the
 * migrations, and not at the upload.
 *
 * @param output - The path of `.vercel/output`, with the function's folder in it.
 * @param limits - The limits, `OUTPUT_LIMITS` in the build.
 * @returns The number of files and symbolic links of the whole output, and the bytes of the
 *   function's files.
 * @throws {Error} When the function holds a package of `devOnlyPackages` or misses one of
 *   `runtimePackages`, or the output exceeds a limit.
 */
async function checkLimits(
	output: string,
	limits: OutputLimits,
): Promise<{ readonly entries: number; readonly functionBytes: number }> {
	const entries = await listEntries(output);
	checkPackages(packagesIn(entries, functionDirOf(output)), limits);
	if (entries.length > limits.maxEntries) {
		throw new Error(
			`The output has ${entries.length} files and links; Vercel accepts at most ${limits.maxEntries}.`,
		);
	}
	const functionBytes = await bytesOf(entries, functionDirOf(output));
	if (functionBytes > limits.maxFunctionBytes) {
		throw new Error(
			`The function has ${functionBytes} bytes; Vercel accepts at most ${limits.maxFunctionBytes} unzipped.`,
		);
	}
	return { entries: entries.length, functionBytes };
}

if (import.meta.main) {
	const root = fileURLToPath(new URL('../../../', import.meta.url));
	const output = path.join(root, '.vercel/output');
	const manifest: unknown = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
	const { engines } = z.object({ engines: z.object({ node: z.string() }) }).parse(manifest);
	const config = functionConfig(functionRuntime(engines.node));
	// oxlint-disable-next-line node/no-process-env -- a build input: the pnpm that runs this script
	const pnpm = pnpmCommand(process.env.npm_execpath, process.execPath);

	// Nothing of an earlier build stays, `vercel build`'s `builds.json` above all.
	await rm(output, { force: true, recursive: true });
	await cp(path.join(root, 'apps/web/dist/web/browser'), path.join(output, 'static'), {
		recursive: true,
	});
	const deploy = ['deploy', '--filter', '@wegweiser/api', '--prod', functionDirOf(output)];
	await run(pnpm.command, [...pnpm.args, ...deploy]);
	await writeConfigs(output, config);
	await checkOutput(output, config);
	const { entries, functionBytes } = await checkLimits(output, OUTPUT_LIMITS);
	console.info(
		`Wrote ${output} (${config.runtime}): ${entries} files and links, function ${functionBytes} bytes.`,
	);
}

export {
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
};
