import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vite-plus/test';

// The workflows are read as text: the checks below guard supply-chain rules, not YAML structure.
async function read(name: string): Promise<string> {
	return readFile(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8');
}

const workflows = { 'ci.yml': await read('ci.yml'), 'release.yml': await read('release.yml') };

describe('ci.yml', () => {
	it.each(['vp check', 'check:catalog', 'pnpm cspell', 'pnpm cve', 'commitlint --from'])(
		'runs %s',
		(command) => {
			expect(workflows['ci.yml']).toContain(command);
		},
	);
});

describe('ci.yml trigger', () => {
	it('runs push only on main', () => {
		expect(workflows['ci.yml']).toMatch(/^ {2}push:\n {4}branches: \[main\]$/mu);
	});
});

describe.each(Object.entries(workflows))('%s', (_name, text) => {
	it('pins every action to a commit SHA with a version comment', () => {
		const uses = text.split('\n').filter((line) => /^\s*(?:- )?uses:/u.test(line));

		expect(uses.length).toBeGreaterThan(0);

		for (const line of uses) {
			expect(line).toMatch(/@[0-9a-f]{40} # v/u);
		}
	});

	it('never uses pull_request_target', () => {
		expect(text).not.toContain('pull_request_target');
	});

	it('declares read-only contents permission at the top level', () => {
		expect(text).toMatch(/^permissions:\n\s+contents: read$/mu);
	});
});
