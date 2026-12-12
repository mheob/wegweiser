import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vite-plus/test';

// The workflows are read as text: the checks below guard supply-chain rules, not YAML structure.
async function read(name: string): Promise<string> {
	return readFile(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8');
}

const workflows = { 'ci.yml': await read('ci.yml'), 'release.yml': await read('release.yml') };

describe('ci.yml', () => {
	it.each([
		'vp check --deny-warnings',
		'vp test run',
		'check:catalog',
		'pnpm cspell',
		'pnpm cve',
		'commitlint --from',
	])('runs %s', (command) => {
		expect(workflows['ci.yml']).toContain(command);
	});

	it('lints the pull request title, passed through env', () => {
		const text = workflows['ci.yml'];

		expect(text).toContain(`PR_TITLE: \${{ github.event.pull_request.title }}`);
		expect(text).toContain('"$PR_TITLE" | pnpm exec commitlint');
		expect(text).toContain('types: [opened, synchronize, reopened, edited]');
	});

	it('uses the pull request title only in the env entry, never inline in a run command', () => {
		const lines = workflows['ci.yml']
			.split('\n')
			.filter((line) => line.includes('github.event.pull_request.title'));

		expect(lines.map((line) => line.trim())).toStrictEqual([
			`PR_TITLE: \${{ github.event.pull_request.title }}`,
		]);
	});
});

describe('ci.yml sonar job', () => {
	it('exists and runs for pushes and same-repository pull requests only', () => {
		const text = workflows['ci.yml'];

		expect(text).toMatch(/^ {2}sonar:$/mu);
		expect(text).toContain(
			"if: github.event_name == 'push' || github.event.pull_request.head.repo.full_name == github.repository",
		);
	});
});

describe('repository files', () => {
	it('names @mheob as the owner of everything in CODEOWNERS', async () => {
		const codeowners = await readFile(new URL('../.github/CODEOWNERS', import.meta.url), 'utf8');

		expect(codeowners).toMatch(/^\* @mheob$/mu);
	});

	it('extends the shared Renovate preset in .github/renovate.json', async () => {
		const renovate: unknown = JSON.parse(
			await readFile(new URL('../.github/renovate.json', import.meta.url), 'utf8'),
		);

		expect(renovate).toHaveProperty('extends', ['github>mheob/renovate-config']);
	});
});

describe('release.yml', () => {
	it('runs only on main, also when dispatched by hand', () => {
		expect(workflows['release.yml']).toContain("if: github.ref == 'refs/heads/main'");
	});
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
