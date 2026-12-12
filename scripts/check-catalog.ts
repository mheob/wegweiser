// Checks that every package.json takes its external versions from the pnpm catalog and its
// internal packages from the workspace. Prints one line per violation and exits with code 1.

import { readdir, readFile } from 'node:fs/promises';

type JsonObject = Readonly<Record<string, unknown>>;

interface Manifest {
	/** The path of the package.json, relative to the repository root. */
	readonly path: string;
	readonly json: unknown;
}

const DEPENDENCY_FIELDS = [
	'dependencies',
	'devDependencies',
	'peerDependencies',
	'optionalDependencies',
] as const;

/** `catalog:`, a named catalog like `catalog:legacy`, or `workspace:*`. */
const ALLOWED_SPEC = /^(?:catalog:[\w.-]*|workspace:\*)$/u;

function isJsonObject(value: unknown): value is JsonObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Lists the dependencies whose version does not come from the catalog or the workspace.
 *
 * @param manifests - The parsed package.json files.
 * @returns One `<package>: <dependency> = <spec>` line per violation.
 */
// A CLI script: the entry block at the end uses `checkCatalog`, so the export cannot come last.
// oxlint-disable-next-line import/exports-last
export function checkCatalog(manifests: readonly Manifest[]): string[] {
	return manifests.flatMap(({ path, json }) => {
		if (!isJsonObject(json)) return [];
		const packageName = typeof json.name === 'string' ? json.name : path;

		return DEPENDENCY_FIELDS.flatMap((field) => {
			const dependencies = json[field];
			if (!isJsonObject(dependencies)) return [];

			return Object.entries(dependencies)
				.filter(
					([, spec]: readonly [string, unknown]) =>
						typeof spec !== 'string' || !ALLOWED_SPEC.test(spec),
				)
				.map(
					([name, spec]: readonly [string, unknown]) =>
						`${path} (${packageName}): ${name} = ${String(spec)}`,
				);
		});
	});
}

const rootUrl = new URL('../', import.meta.url);

function isMissingFile(error: unknown): boolean {
	return (
		error instanceof Error && 'code' in error && ['ENOENT', 'ENOTDIR'].includes(String(error.code))
	);
}

/**
 * Reads a package.json relative to the repository root.
 *
 * @param path - The path of the package.json.
 * @returns The manifest, or `null` when the file does not exist.
 */
async function readManifest(path: string): Promise<Manifest | null> {
	try {
		return { json: JSON.parse(await readFile(new URL(path, rootUrl), 'utf8')) as unknown, path };
	} catch (error) {
		if (isMissingFile(error)) return null;
		throw error;
	}
}

/** The globbed folders of the workspace (`apps/*` and `packages/*` in pnpm-workspace.yaml). */
const WORKSPACE_FOLDERS = ['apps', 'packages'] as const;

/** The single-package workspace entries (`e2e` and `tools`). */
const WORKSPACE_PACKAGES = ['e2e', 'tools'] as const;

async function listManifestPaths(): Promise<string[]> {
	const globbed = await Promise.all(
		WORKSPACE_FOLDERS.map(async (folder) => {
			try {
				const names = await readdir(new URL(`${folder}/`, rootUrl));
				return names.map((name) => `${folder}/${name}/package.json`);
			} catch (error) {
				if (isMissingFile(error)) return [];
				throw error;
			}
		}),
	);

	return [
		'package.json',
		...globbed.flat(),
		...WORKSPACE_PACKAGES.map((name) => `${name}/package.json`),
	];
}

if (import.meta.main) {
	const paths = await listManifestPaths();
	const manifests = await Promise.all(paths.map(async (path) => readManifest(path)));
	const violations = checkCatalog(
		manifests.filter((manifest): manifest is Manifest => manifest !== null),
	);

	if (violations.length > 0) {
		console.error(violations.join('\n'));
		process.exitCode = 1;
	}
}
