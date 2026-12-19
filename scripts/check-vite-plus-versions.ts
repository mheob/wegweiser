// Checks that the installed toolchain is the one `vite-plus` was released with. `vite-plus` pins
// `vite` (an `npm:` alias of its core package) and `vitest` to exact versions in its
// package.json; `@vitest/coverage-v8` and `@vitest/browser-playwright` must match `vitest`. The
// `vite@*` and `vitest@*` overrides in pnpm-workspace.yaml force the catalog's versions onto those
// pins, so a catalog entry that drifts from them installs without an error.
// Every workspace project must also get the root's copy of `vite-plus`: when pnpm installs it
// twice (two peer variants), the tests import `vite-plus/test` from another copy than the `vp` that
// runs them, and every test file fails with `Cannot read properties of undefined (reading 'config')`.
// This script compares what is installed with what `vite-plus` declares and exits with code 1 on
// a mismatch. Run it after `pnpm install`: `pnpm check:vite-plus`.

import { readdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

type JsonObject = Readonly<Record<string, unknown>>;

interface PackageId {
	readonly name: string;
	readonly version: string;
}

/** A package that must be installed at the version `vite-plus` declares for it. */
interface Expectation {
	/** Who resolves the package, for the report. */
	readonly from: string;
	/** The `package.json` it is resolved from. */
	readonly fromManifest: string;
	/** The name it is imported by. */
	readonly specifier: string;
	readonly expected: PackageId;
}

const rootUrl = new URL('../', import.meta.url);

function isJsonObject(value: unknown): value is JsonObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Reads a package.json.
 *
 * @param path - The absolute path of the file.
 * @returns The parsed file.
 */
async function readManifest(path: string): Promise<JsonObject> {
	const json: unknown = JSON.parse(await readFile(path, 'utf8'));
	if (!isJsonObject(json)) throw new TypeError(`${path} is not a JSON object.`);
	return json;
}

/**
 * Resolves a package the way `import` does from the given package and reads its name and version.
 *
 * @param fromManifest - The package.json of the importing package.
 * @param specifier - The name the package is imported by.
 * @returns The path of the resolved package.json and the package's name and version.
 */
async function resolveInstalled(
	fromManifest: string,
	specifier: string,
): Promise<{ path: string; id: PackageId }> {
	const path = createRequire(fromManifest).resolve(`${specifier}/package.json`);
	const { name, version } = await readManifest(path);
	if (typeof name !== 'string' || typeof version !== 'string') {
		throw new TypeError(`${path} has no name and version.`);
	}
	return { id: { name, version }, path };
}

/**
 * What `vite-plus` declares for one of its dependencies: an exact version, or for `vite` an alias
 * `npm:<name>@<version>`.
 *
 * @param vitePlus - The package.json of `vite-plus`.
 * @param dependency - The dependency's name.
 * @returns The package name and version it must be installed as.
 */
function declaredDependency(vitePlus: JsonObject, dependency: string): PackageId {
	const { dependencies } = vitePlus;
	const spec = isJsonObject(dependencies) ? dependencies[dependency] : undefined;
	if (typeof spec !== 'string') {
		throw new TypeError(`vite-plus declares no dependencies.${dependency} to check against.`);
	}
	if (!spec.startsWith('npm:')) return { name: dependency, version: spec };
	const alias = spec.slice('npm:'.length);
	const versionAt = alias.lastIndexOf('@');
	return { name: alias.slice(0, versionAt), version: alias.slice(versionAt + 1) };
}

/**
 * Describes a package as `name@version`.
 *
 * @param id - The package.
 * @returns The description.
 */
function label(id: PackageId): string {
	return `${id.name}@${id.version}`;
}

/** The globbed folders of the workspace (`apps/*` and `packages/*` in pnpm-workspace.yaml). */
const WORKSPACE_FOLDERS = ['apps', 'packages'] as const;

/** The single-package workspace entries (`e2e` and `tools`). */
const WORKSPACE_PACKAGES = ['e2e', 'tools'] as const;

function isMissingFile(error: unknown): boolean {
	return (
		error instanceof Error && 'code' in error && ['ENOENT', 'ENOTDIR'].includes(String(error.code))
	);
}

/**
 * Tells whether a workspace project depends on `vite-plus`.
 *
 * @param manifest - The absolute path of its package.json.
 * @returns Whether it does; `false` when the file does not exist.
 */
async function dependsOnVitePlus(manifest: string): Promise<boolean> {
	const json = await readManifest(manifest).catch((error: unknown) => {
		if (isMissingFile(error)) return null;
		throw error;
	});
	if (json === null) return false;

	return ['dependencies', 'devDependencies'].some((field) => {
		const dependencies = json[field];
		return isJsonObject(dependencies) && 'vite-plus' in dependencies;
	});
}

/**
 * Lists the package.json files of the workspace projects besides the root that depend on
 * `vite-plus`.
 *
 * @returns Their paths, relative to the repository root.
 */
async function listVitePlusProjects(): Promise<string[]> {
	const globbed = await Promise.all(
		WORKSPACE_FOLDERS.map(async (folder) => {
			const names = await readdir(new URL(`${folder}/`, rootUrl));
			return names.map((name) => `${folder}/${name}/package.json`);
		}),
	);
	const manifests = [
		...globbed.flat(),
		...WORKSPACE_PACKAGES.map((name) => `${name}/package.json`),
	];
	const used = await Promise.all(
		manifests.map(async (manifest) => dependsOnVitePlus(fileURLToPath(new URL(manifest, rootUrl)))),
	);

	return manifests.filter((_manifest, index) => used[index] === true);
}

const rootManifest = fileURLToPath(new URL('package.json', rootUrl));
const webManifest = fileURLToPath(new URL('apps/web/package.json', rootUrl));
const vitePlus = await resolveInstalled(rootManifest, 'vite-plus');
const vitePlusManifest = await readManifest(vitePlus.path);
const vite = declaredDependency(vitePlusManifest, 'vite');
const vitest = declaredDependency(vitePlusManifest, 'vitest');
// The Angular CLI's builder pins its own `vite` and takes `vitest` as a peer; it must get the same copies.
const angularBuild = await resolveInstalled(webManifest, '@angular/build');

const expectations: readonly Expectation[] = [
	{ expected: vite, from: 'vite-plus', fromManifest: vitePlus.path, specifier: 'vite' },
	{ expected: vitest, from: 'vite-plus', fromManifest: vitePlus.path, specifier: 'vitest' },
	// The coverage provider must be the Vitest it measures for (it is a root devDependency).
	{
		expected: { name: '@vitest/coverage-v8', version: vitest.version },
		from: 'the root',
		fromManifest: rootManifest,
		specifier: '@vitest/coverage-v8',
	},
	{ expected: vite, from: '@angular/build', fromManifest: angularBuild.path, specifier: 'vite' },
	{
		expected: vitest,
		from: '@angular/build',
		fromManifest: angularBuild.path,
		specifier: 'vitest',
	},
	{ expected: vitest, from: 'apps/web', fromManifest: webManifest, specifier: 'vitest' },
	// Storybook's browser tests: vite-plus declares it as a peer at exactly its Vitest version.
	{
		expected: { name: '@vitest/browser-playwright', version: vitest.version },
		from: 'apps/web',
		fromManifest: webManifest,
		specifier: '@vitest/browser-playwright',
	},
];

/**
 * Resolves one package and compares it with what `vite-plus` declares.
 *
 * @param expectation - The package, who resolves it and the version it must have.
 * @returns One line per mismatch (none or one).
 */
async function findMismatch(expectation: Expectation): Promise<string[]> {
	const { expected, from, fromManifest, specifier } = expectation;
	const { id: actual } = await resolveInstalled(fromManifest, specifier);
	return actual.name === expected.name && actual.version === expected.version
		? []
		: [
				`${from} resolves ${specifier} to ${label(actual)}, ` +
					`but vite-plus ${label(vitePlus.id)} declares ${label(expected)}.`,
			];
}

/**
 * Shows the folder of a package.json relative to the repository root.
 *
 * @param manifest - The path of the package.json, absolute or relative to the root.
 * @returns The folder, for the report.
 */
function folderOf(manifest: string): string {
	const root = fileURLToPath(rootUrl);
	const relativeManifest = manifest.startsWith(root) ? manifest.slice(root.length) : manifest;
	return relativeManifest.replace(/\/?package\.json$/u, '') || '.';
}

/**
 * Resolves `vite-plus` from one workspace project and compares it with the root's copy.
 *
 * @param manifest - The project's package.json, relative to the repository root.
 * @returns One line when the project gets another copy, else none.
 */
async function findOtherCopy(manifest: string): Promise<string[]> {
	const copy = await resolveInstalled(fileURLToPath(new URL(manifest, rootUrl)), 'vite-plus');
	return copy.path === vitePlus.path
		? []
		: [
				`${folderOf(manifest)} resolves vite-plus from ${folderOf(copy.path)}, ` +
					`the root from ${folderOf(vitePlus.path)}.`,
			];
}

const projects = await listVitePlusProjects();
const [versionResults, copyResults] = await Promise.all([
	Promise.all(expectations.map(async (expectation) => findMismatch(expectation))),
	Promise.all(projects.map(async (manifest) => findOtherCopy(manifest))),
]);
const mismatches = versionResults.flat();
const otherCopies = copyResults.flat();

if (mismatches.length > 0) {
	console.error(
		[
			...mismatches,
			'Set the catalog entries of vite and vitest in pnpm-workspace.yaml to these versions',
			'(`vp toolchain vite-plus-core`, `vp toolchain vitest`; @vitest/coverage-v8 and @vitest/browser-playwright take the vitest version) and run `pnpm install`.',
		].join('\n'),
	);
	process.exitCode = 1;
}

if (otherCopies.length > 0) {
	console.error(
		[
			...otherCopies,
			'pnpm installed vite-plus more than once (peer variants; `grep "^  vite-plus@" pnpm-lock.yaml`).',
			'Find the peer that differs between the variants; see `@noble/hashes` in pnpm-workspace.yaml.',
		].join('\n'),
	);
	process.exitCode = 1;
}

if (mismatches.length === 0 && otherCopies.length === 0) {
	console.log(
		`vite-plus ${vitePlus.id.version}: vite ${label(vite)} and vitest ${label(vitest)} are installed as declared, ` +
			`one vite-plus for the root and ${projects.length} projects.`,
	);
}
