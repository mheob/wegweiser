// Writes the delivery on Vercel as a Build Output (API v3) to `.vercel/output/` at the repository
// root, for `vercel deploy --prebuilt`. Vercel builds nothing itself. Run it after the workspace
// build (`pnpm run build`): `pnpm --filter @wegweiser/api run build:vercel`.
//
// - `static/`: the web build, which Vercel's CDN serves.
// - `functions/api.func/`: the API as one Vercel Function: the production install of this package
//   (`pnpm deploy`, as in the Dockerfile) with `dist/vercel.js` as its entry.
// - `config.json`: the routes. Every response gets `SECURITY_HEADERS`, and `/api` and below also get
//   `API_RESPONSE_HEADERS` (never cached); files and the function answer by their own paths; `/api` and below go to the function; every other path gets the web app.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, cp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { z } from 'zod';

import { API_RESPONSE_HEADERS, SECURITY_HEADERS } from '#/security-headers';

/** The name of the API's function, and with it the path that reaches it: `/api`. */
const FUNCTION_NAME = 'api';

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
	readonly regions: readonly string[];
	readonly runtime: string;
	readonly shouldAddHelpers: boolean;
	readonly shouldAddSourcemapSupport: boolean;
}

/**
 * The routes of the Build Output, in the order Vercel applies them.
 *
 * @param headers - The headers of every response, `SECURITY_HEADERS` in the build.
 * @returns The content of `config.json`.
 */
function outputConfig(headers: Readonly<Record<string, string>>): {
	readonly routes: readonly Route[];
	readonly version: 3;
} {
	return {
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
 *   itself.
 */
function functionConfig(runtime: string): FunctionConfig {
	return {
		handler: 'dist/vercel.js',
		launcherType: 'Nodejs',
		regions: ['fra1'],
		runtime,
		shouldAddHelpers: false,
		shouldAddSourcemapSupport: true,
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
	console.info(`Wrote ${output} (${config.runtime}).`);
}

export {
	FUNCTION_NAME,
	checkOutput,
	functionConfig,
	functionRuntime,
	outputConfig,
	pnpmCommand,
	run,
	writeConfigs,
	writeJson,
};
