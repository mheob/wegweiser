import { glob, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vite-plus/test';

// oxlint-disable-next-line no-restricted-imports -- the catalog of another package, which `#/…` does not map
import { maintenanceArea } from '../../packages/shared/src/i18n/messages/de/lazy/maintenance';
// oxlint-disable-next-line no-restricted-imports -- as above
import { projectSettingsArea } from '../../packages/shared/src/i18n/messages/de/lazy/project-settings';

/*
 * The German texts of the project settings and of the maintenance are known only after their pages
 * have registered them. Anywhere else a person would read the key, and only until they have opened the settings once.
 */

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SOURCES = [
	'apps/web/src/app/**/*.{ts,html}',
	'apps/api/src/**/*.ts',
	'packages/shared/src/**/*.ts',
];
const CATALOGS = 'packages/shared/src/i18n/messages/';
const PROJECTS = 'apps/web/src/app/projects/';

/** The settings page and the parts that only it shows. */
const SETTINGS = new Set([
	'archive-settings',
	'delete-field-dialog',
	'delete-section-dialog',
	'field-options',
	'field-settings',
	'name-settings',
	'named-row',
	'named-rows',
	'project-history',
	'project-settings-page',
	'rights-settings',
	'row-adder',
	'section-settings',
]);

/** The routes load the page lazily, so they may name it. */
const ROUTES = 'apps/web/src/app/app.routes.ts';

const TEST_ONLY = /\.(?:spec|stories)\.ts$|\/testing\//u;
const QUOTES = ["'", '"', '`'];

/**
 * @param file - A path from the root of the repository.
 * @returns Whether the file belongs to the settings page.
 */
function isSettings(file: string): boolean {
	return file.startsWith(PROJECTS) && SETTINGS.has(path.parse(file).name);
}

/** The folder whose pages show the texts of the maintenance. */
const MAINTENANCE = 'apps/web/src/app/maintenance/';

/** The lazy areas: whether a file belongs to one, which then may use its texts. */
type Inside = (file: string) => boolean;

/**
 * @param inside - Whether a file belongs to the area.
 * @returns The source of each app file outside it, by path.
 */
async function sourcesOutside(inside: Inside = isSettings): Promise<ReadonlyMap<string, string>> {
	const found = new Map<string, string>();
	for await (const file of glob(SOURCES, { cwd: ROOT })) {
		if (!TEST_ONLY.test(file) && !inside(file) && !file.startsWith(CATALOGS)) {
			found.set(file, await readFile(path.join(ROOT, file), 'utf8'));
		}
	}
	return found;
}

/**
 * @param keys - Moved keys.
 * @returns What each of them starts with, such as `projects.fieldType.`.
 */
function prefixesOf(keys: readonly string[]): ReadonlySet<string> {
	return new Set(keys.map((key) => key.slice(0, key.lastIndexOf('.') + 1)));
}

const PREFIXES = prefixesOf(Object.keys(projectSettingsArea));

/**
 * Finds keys that are put together, such as `projects.fieldType.${type}` or the prefix in quotes with
 * something added to it.
 *
 * @param source - The source of a file.
 * @param prefixes - What the moved keys start with.
 * @returns The prefixes of moved keys that something follows there.
 */
function builtFrom(source: string, prefixes: ReadonlySet<string> = PREFIXES): string[] {
	return [...prefixes].filter((prefix) =>
		QUOTES.some((quote) => ['${', quote].some((end) => source.includes(`${quote}${prefix}${end}`))),
	);
}

/**
 * @param texts - Message keys or import paths.
 * @param inside - Whether a file may use them; the settings without it.
 * @returns Each of them that stands in quotes outside the settings, with its file.
 */
async function findings(texts: readonly string[], inside?: Inside): Promise<string[]> {
	return [...(await sourcesOutside(inside))].flatMap(([file, source]) =>
		texts
			.filter((text) => QUOTES.some((quote) => source.includes(`${quote}${text}${quote}`)))
			.map((text) => `${file}: ${text}`),
	);
}

describe('the texts of the project settings', () => {
	it('sees the app files outside the settings', async () => {
		await expect(findings(['projects.settings.open'])).resolves.toStrictEqual([
			`${PROJECTS}project-page.html: projects.settings.open`,
		]);
	});

	it('are used by the settings only', async () => {
		await expect(findings(Object.keys(projectSettingsArea))).resolves.toStrictEqual([]);
	});

	it('are not put together outside the settings', async () => {
		const sources = [...(await sourcesOutside())];

		expect(
			sources.flatMap(([file, source]) => builtFrom(source).map((key) => `${file}: ${key}`)),
		).toStrictEqual([]);
	});

	it.each([
		[`translate(\`projects.fieldType.\${type}\`)`, ['projects.fieldType.']],
		["translate('projects.options.' + name)", ['projects.options.']],
		["translate('projects.settings.open')", []],
	])('finds a key that is put together in %s', (source, expected) => {
		expect(builtFrom(source)).toStrictEqual(expected);
	});

	it('are shown by parts that no other page imports', async () => {
		const parts = [...SETTINGS].map((name) => `#/projects/${name}`);

		await expect(findings(parts)).resolves.toStrictEqual([
			`${ROUTES}: #/projects/project-settings-page`,
		]);
	});
});

/**
 * @param file - A path from the root of the repository.
 * @returns Whether the file belongs to the maintenance.
 */
const isMaintenance: Inside = (file) => file.startsWith(MAINTENANCE);

describe('the texts of the maintenance', () => {
	it('are used by the maintenance only', async () => {
		await expect(findings(Object.keys(maintenanceArea), isMaintenance)).resolves.toStrictEqual([]);
	});

	it('are not put together outside the maintenance', async () => {
		const prefixes = prefixesOf(Object.keys(maintenanceArea));
		const sources = [...(await sourcesOutside(isMaintenance))];

		expect(
			sources.flatMap(([file, source]) =>
				builtFrom(source, prefixes).map((key) => `${file}: ${key}`),
			),
		).toStrictEqual([]);
	});
});
