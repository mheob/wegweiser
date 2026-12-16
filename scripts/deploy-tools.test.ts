import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vite-plus/test';

// `deploy-tools/` is the pnpm project of the Vercel CLI, outside the root workspace. Its files are
// read as text, like the workflows: the checks guard supply-chain rules, not YAML structure.
async function read(path: string): Promise<string> {
	return readFile(new URL(`../${path}`, import.meta.url), 'utf8');
}

/**
 * The value of a top-level setting in a pnpm-workspace.yaml.
 *
 * @param text - The file.
 * @param key - The setting.
 * @returns The value as written, empty when the file does not set it.
 */
function setting(text: string, key: string): string {
	const line = text.split('\n').find((candidate) => candidate.startsWith(`${key}: `));
	return line?.slice(key.length + 2) ?? '';
}

/**
 * The entries of a top-level list in a pnpm-workspace.yaml, without quotes.
 *
 * @param text - The file.
 * @param key - The list.
 * @returns The entries, in file order.
 */
function list(text: string, key: string): string[] {
	const [, after = ''] = text.split(`\n${key}:\n`);
	const entries: string[] = [];

	for (const line of after.split('\n')) {
		if (!line.startsWith('  - ')) break;
		entries.push(line.slice('  - '.length).replaceAll('"', ''));
	}
	return entries;
}

/**
 * The value of a field in a package.json, found by its key on its own line.
 *
 * @param text - The file.
 * @param key - The field, such as `packageManager` or `node` (in `engines`).
 * @returns The value as written, empty when no line has the key.
 */
function field(text: string, key: string): string {
	const line = text
		.split('\n')
		.map((candidate) => candidate.trim())
		.find((candidate) => candidate.startsWith(`"${key}": `));
	return line?.slice(key.length + 4).replace(/,$/u, '') ?? '';
}

const root = {
	manifest: await read('package.json'),
	workspace: await read('pnpm-workspace.yaml'),
};
const tools = {
	lockfile: await read('deploy-tools/pnpm-lock.yaml'),
	manifest: await read('deploy-tools/package.json'),
	workspace: await read('deploy-tools/pnpm-workspace.yaml'),
};
const excluded = list(tools.workspace, 'trustPolicyExclude');
const [, version = ''] = excluded.find((entry) => entry.startsWith('vercel@'))?.split('@') ?? [];

describe('deploy-tools/pnpm-workspace.yaml', () => {
	it.each(['strictDepBuilds', 'blockExoticSubdeps', 'trustPolicy', 'minimumReleaseAge'])(
		'sets %s like the root',
		(key) => {
			expect(setting(tools.workspace, key)).not.toBe('');
			expect(setting(tools.workspace, key)).toBe(setting(root.workspace, key));
		},
	);

	// A name without a version would let any later release past the trust policy.
	it('excludes exact versions only from the trust policy, all of the installed vercel', () => {
		expect(version).toMatch(/^\d+\.\d+\.\d+$/u);
		expect(excluded).not.toStrictEqual([]);

		for (const entry of excluded) {
			expect(entry).toMatch(/^(?:@vercel\/)?[\w.-]+@\d+\.\d+\.\d+$/u);
			expect(entry.endsWith(`@${version}`)).toBe(true);
		}
	});
});

describe('deploy-tools/package.json', () => {
	it('installs the vercel version that the trust policy excludes', () => {
		expect(field(tools.manifest, 'vercel')).toBe(`"${version}"`);
	});

	it.each(['packageManager', 'node'])('has the root %s', (key) => {
		expect(field(tools.manifest, key)).not.toBe('');
		expect(field(tools.manifest, key)).toBe(field(root.manifest, key));
	});
});

// pnpm skips a refused optional dependency without an error. Without its native package in the
// lockfile, the CLI on the CI runner would download its binary at run time.
describe('deploy-tools/pnpm-lock.yaml', () => {
	it('locks the native binary of the CI runner (Linux x64)', () => {
		expect(excluded).toContain(`@vercel/vc-native-linux-x64@${version}`);
		expect(tools.lockfile).toContain(
			`\n  '@vercel/vc-native-linux-x64@${version}':\n    resolution:`,
		);
		expect(tools.lockfile).toContain(`\n      '@vercel/vc-native-linux-x64': ${version}\n`);
	});
});
