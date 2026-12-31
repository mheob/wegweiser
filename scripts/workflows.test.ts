import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vite-plus/test';

// The workflows are read as text: the checks below guard supply-chain rules, not YAML structure.
async function read(name: string): Promise<string> {
	return readFile(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8');
}

/**
 * The commands of the root `ci` script, which reproduces the CI jobs locally.
 *
 * @returns The commands, in the order the script runs them.
 */
async function readCiScript(): Promise<string[]> {
	const manifest: unknown = JSON.parse(
		await readFile(new URL('../package.json', import.meta.url), 'utf8'),
	);

	if (
		typeof manifest !== 'object' ||
		manifest === null ||
		!('scripts' in manifest) ||
		typeof manifest.scripts !== 'object' ||
		manifest.scripts === null ||
		!('ci' in manifest.scripts) ||
		typeof manifest.scripts.ci !== 'string'
	) {
		throw new Error('package.json has no ci script');
	}
	return manifest.scripts.ci.split(' && ');
}

/**
 * The names of the jobs in a workflow, in file order.
 *
 * @param text - The workflow file.
 * @returns The job names.
 */
function jobNames(text: string): string[] {
	const [, jobs = ''] = text.split(/^jobs:$/mu);
	return jobs
		.split('\n')
		.filter((line) => /^ {2}[\w-]+:$/u.test(line))
		.map((line) => line.trim().slice(0, -1));
}

/**
 * The lines of one job, from its name to the next line at the same or a lower indentation.
 *
 * @param text - The workflow file.
 * @param name - The job name.
 * @returns The job's text, empty when the workflow has no such job.
 */
function job(text: string, name: string): string {
	const lines = text.split('\n');
	const start = lines.indexOf(`  ${name}:`);

	if (start === -1) {
		return '';
	}
	const end = lines.findIndex((line, index) => index > start && /^ {0,2}\S/u.test(line));
	return lines.slice(start, end === -1 ? undefined : end).join('\n');
}

// The Vercel CLI lives in its own pnpm project, `deploy-tools/`, outside the root workspace.
const VERCEL_CLI = 'deploy-tools/node_modules/.bin/vercel';
const VERCEL_CLI_INSTALL = 'run: pnpm --dir deploy-tools install --frozen-lockfile';

/**
 * Counts the Vercel CLI commands in a workflow or a job.
 *
 * @param text - The workflow file or one job of it.
 * @returns How often the CLI's binary occurs.
 */
function vercelCommands(text: string): number {
	return text.split(VERCEL_CLI).length - 1;
}

/**
 * The text of every `actions/checkout` step: from its `uses:` line to the next step.
 *
 * @param text - The workflow file.
 * @returns One text per checkout step.
 */
function checkoutSteps(text: string): string[] {
	const lines = text.split('\n');
	return lines.flatMap((line, start) => {
		if (!line.includes('actions/checkout@')) {
			return [];
		}
		const indent = /^\s*/u.exec(line)?.[0].length ?? 0;
		// The step ends at the next non-blank line at the same or a lower indentation.
		const next = new RegExp(`^ {0,${indent}}\\S`, 'u');
		const rest = lines.slice(start + 1);
		const end = rest.findIndex((candidate) => next.test(candidate));
		return [rest.slice(0, end === -1 ? undefined : end).join('\n')];
	});
}

const workflows = {
	'ci.yml': await read('ci.yml'),
	'deploy.yml': await read('deploy.yml'),
	'release.yml': await read('release.yml'),
	'renew-screenshots.yml': await read('renew-screenshots.yml'),
	'storybook.yml': await read('storybook.yml'),
};

const ciCommands = await readCiScript();

// The commands of the one-line `run:` steps in ci.yml.
const ciRuns = workflows['ci.yml']
	.split('\n')
	.map((line) => line.trim())
	.filter((line) => line.startsWith('run: '))
	.map((line) => line.slice('run: '.length));

describe('ci.yml', () => {
	it('has the jobs changes, check, test, build, e2e and screenshots', () => {
		expect(jobNames(workflows['ci.yml'])).toStrictEqual([
			'changes',
			'check',
			'test',
			'build',
			'e2e',
			'screenshots',
		]);
	});

	// A step may add arguments (`vp test run --coverage`), but `… run test` is not `… run test:stories`.
	it.each(ciCommands)('runs %s, like the root ci script', (command) => {
		const steps = ciRuns.filter((run) => `${run} `.startsWith(`${command} `));

		expect(steps).not.toStrictEqual([]);
	});

	it.each(['pnpm cve', 'commitlint --from'])(
		'runs %s, which the root ci script leaves out',
		(command) => {
			expect(job(workflows['ci.yml'], 'check')).toContain(command);
		},
	);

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

describe('ci.yml docs-only changes', () => {
	const text = workflows['ci.yml'];
	const changes = job(text, 'changes');
	const pattern = new RegExp(
		/DOCS_PATTERN: '(?<pattern>[^']+)'/u.exec(changes)?.[1] ?? '(?!)',
		'u',
	);
	const condition = "!cancelled() && needs.changes.outputs.code != 'false'";

	it.each([
		'README.md',
		'docs/agents/ui.md',
		'docs/mockups/board.png',
		'.changeset/a.md',
		'LICENSE',
	])('treats %s as documentation', (path) => {
		expect(pattern.test(path)).toBe(true);
	});

	it.each([
		'apps/web/src/app/app.ts',
		'.github/workflows/ci.yml',
		'.github/CODEOWNERS',
		'pnpm-lock.yaml',
		'.changeset/config.json',
		'apps/web/src/app/docs/page.ts',
		'notes.mdx',
	])('treats %s as code', (path) => {
		expect(pattern.test(path)).toBe(false);
	});

	// A workflow path filter would leave the required checks pending; a skipped job counts as passed.
	it('filters jobs, never the workflow', () => {
		expect(text).not.toMatch(/^\s+paths(?:-ignore)?:/mu);
	});

	// A failed `changes` job skips its dependents by default, and a skipped required check passes.
	it.each(['test', 'build', 'e2e'])(
		'runs %s unless changes says that only docs changed',
		(name) => {
			expect(job(text, name)).toContain(`    needs: changes\n    if: \${{ ${condition} }}`);
		},
	);

	it('runs screenshots after a successful e2e under the same condition', () => {
		expect(job(text, 'screenshots')).toContain(
			`    needs: [changes, e2e]\n    if: \${{ ${condition} && needs.e2e.result == 'success' }}`,
		);
	});

	it('always runs check', () => {
		expect(job(text, 'check')).not.toMatch(/^ {4}(?:needs|if):/mu);
	});

	// A docs commit must not turn `main` green, and so deploy, while the code before it is untested.
	it('compares a push with the last green run on main, not with the previous commit', () => {
		expect(changes).toContain('runs?branch=main&event=push&status=success&per_page=1');
		expect(text).not.toContain('github.event.before');
	});

	it('counts a renamed file under both names', () => {
		expect(changes).toContain('git diff --name-only --no-renames');
	});
});

describe('ci.yml test job', () => {
	const test = job(workflows['ci.yml'], 'test');

	it('runs the SonarQube Cloud scan for pushes and same-repository pull requests only', () => {
		expect(test).toContain('SonarSource/sonarqube-scan-action@');
		expect(test).toContain(
			"if: github.event_name == 'push' || github.event.pull_request.head.repo.full_name == github.repository",
		);
		expect(test).toContain(`SONAR_TOKEN: \${{ secrets.SONAR_TOKEN }}`);
	});

	it('scans after both coverage reports exist', () => {
		const scan = test.indexOf('SonarSource/sonarqube-scan-action@');

		expect(test.indexOf('vp test run --coverage')).toBeGreaterThan(-1);
		expect(test.indexOf('vp test run --coverage')).toBeLessThan(scan);
		expect(test.indexOf('--coverage-reporters=lcov')).toBeGreaterThan(-1);
		expect(test.indexOf('--coverage-reporters=lcov')).toBeLessThan(scan);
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
	it('keeps the credentials on its one checkout, and says why', () => {
		const text = workflows['release.yml'];

		expect(text.split('actions/checkout@')).toHaveLength(2);
		expect(text).not.toMatch(/^\s+persist-credentials:/mu);
		expect(text).toContain('the one deliberate exception to `persist-credentials: false`');
	});

	it('runs only on main, also when dispatched by hand', () => {
		expect(workflows['release.yml']).toContain("if: github.ref == 'refs/heads/main'");
	});
});

describe('renew-screenshots.yml', () => {
	const text = workflows['renew-screenshots.yml'];

	it('is started by hand and refuses the default branch', () => {
		expect(text).toMatch(/^ {2}workflow_dispatch:$/mu);
		expect(text).toContain('if: inputs.branch != github.event.repository.default_branch');
		expect(text).not.toContain('pull_request_target');
	});

	// A branch name is text anyone with write access chooses: it must not reach a shell as code.
	it('uses the branch only in the group, the condition, the checkout and an env entry', () => {
		const uses = text
			.split('\n')
			.filter((line) => line.includes('inputs.branch'))
			.map((line) => line.trim());

		expect(uses).toStrictEqual([
			`group: \${{ github.workflow }}-\${{ inputs.branch }}`,
			'if: inputs.branch != github.event.repository.default_branch',
			`ref: \${{ inputs.branch }}`,
			`BRANCH: \${{ inputs.branch }}`,
		]);
	});

	it('creates the token of the helper app only after the generator ran', () => {
		expect(text.indexOf('screenshots:update')).toBeGreaterThan(-1);
		expect(text.indexOf('screenshots:update')).toBeLessThan(
			text.indexOf('create-github-app-token@'),
		);
	});
});

// The project `setup` of the generator runs on the runner, outside the container, and needs Chromium.
describe.each([
	['ci.yml', 'screenshots', '@wegweiser/e2e run screenshots'],
	['renew-screenshots.yml', 'renew', '@wegweiser/e2e run screenshots:update'],
] as const)('%s', (name, jobName, generator) => {
	it('installs Chromium on the runner before it runs the generator', () => {
		const steps = job(workflows[name], jobName);
		const install = steps.indexOf('playwright install --with-deps chromium');

		expect(install).toBeGreaterThan(-1);
		expect(install).toBeLessThan(steps.indexOf(generator));
	});
});

describe('ci.yml trigger', () => {
	it('runs push only on main', () => {
		expect(workflows['ci.yml']).toMatch(/^ {2}push:\n {4}branches: \[main\]$/mu);
	});
});

describe.each([
	['deploy.yml', 'deploy'],
	['storybook.yml', 'storybook'],
] as const)('%s', (name, deployJob) => {
	const text = workflows[name];

	it('runs only after CI succeeded for a push to main of this repository', () => {
		expect(text).toMatch(/^ {2}workflow_run:\n {4}workflows: \[CI\]$/mu);
		expect(text).toContain("github.repository_owner == 'mheob'");
		expect(text).toContain("github.event.workflow_run.conclusion == 'success'");
		// `branches: [main]` alone also matches a pull request from a fork whose branch is named main.
		expect(text).toContain("github.event.workflow_run.event == 'push'");
	});

	// CI runs finish out of order: an older commit must not replace a newer one in production.
	it('deploys only when the tested commit is still the tip of main', () => {
		const tip = job(text, 'tip');

		expect(tip).toContain(`GH_TOKEN: \${{ github.token }}`);
		expect(tip).toContain(`HEAD_SHA: \${{ github.event.workflow_run.head_sha }}`);
		expect(tip).toContain('tip="$(gh api "repos/$REPO/commits/main" --jq .sha)"');
		expect(tip).toContain(
			'if [ "$tip" = "$HEAD_SHA" ]; then\n            echo "current=true" >> "$GITHUB_OUTPUT"',
		);
		expect(job(text, deployJob)).toMatch(
			/^ {4}needs: tip\n {4}if: needs\.tip\.outputs\.current == 'true'$/mu,
		);
	});

	it('runs the tip check before any vercel command, all of which wait for it', () => {
		expect(jobNames(text)).toStrictEqual(['tip', deployJob]);
		expect(vercelCommands(text)).toBeGreaterThan(0);
		expect(vercelCommands(job(text, deployJob))).toBe(vercelCommands(text));
		expect(text.indexOf('commits/main')).toBeLessThan(text.indexOf(VERCEL_CLI));
	});

	it('installs the Vercel CLI from deploy-tools with its lockfile before the first vercel command', () => {
		const steps = job(text, deployJob);

		expect(steps.split(VERCEL_CLI_INSTALL)).toHaveLength(2);
		expect(steps.indexOf(VERCEL_CLI_INSTALL)).toBeLessThan(steps.indexOf(VERCEL_CLI));
	});

	// A run that skips must not wait in the group: GitHub cancels a waiting run when a newer one
	// joins, so a late run of an older commit would cancel the waiting deploy of the tip.
	it('lets only a run that passed the tip check wait for the running deploy', () => {
		const [top = ''] = text.split(/^jobs:$/mu);

		expect(top).not.toContain('concurrency:');
		expect(job(text, deployJob)).toContain(
			`concurrency:\n      group: \${{ needs.tip.outputs.current == 'true' && '${deployJob}' || format('${deployJob}-skipped-{0}', github.run_id) }}\n      cancel-in-progress: false`,
		);
	});

	it('lets no failing step pass', () => {
		expect(text).not.toContain('continue-on-error');
	});

	it('checks out the commit that CI tested', () => {
		expect(text).toContain(`ref: \${{ github.event.workflow_run.head_sha }}`);
	});
});

describe('storybook.yml', () => {
	const text = job(workflows['storybook.yml'], 'storybook');
	const guard = 'run: node scripts/check-storybook-protection.ts "$STORYBOOK_URL"';

	it('checks that the Storybook asks for sign-in before and after the deploy', () => {
		const deploy = text.indexOf(`${VERCEL_CLI} deploy`);

		expect(text.split(guard)).toHaveLength(3);
		expect(deploy).toBeGreaterThan(-1);
		expect(text.indexOf(guard)).toBeLessThan(deploy);
		expect(text.lastIndexOf(guard)).toBeGreaterThan(deploy);
	});

	it('runs the check with Node from setup-vp, against STORYBOOK_URL', () => {
		expect(text).toContain(`STORYBOOK_URL: \${{ vars.STORYBOOK_URL }}`);
		expect(text.indexOf(guard)).toBeGreaterThan(text.indexOf('voidzero-dev/setup-vp@'));
	});
});

describe('deploy.yml order', () => {
	const steps = job(workflows['deploy.yml'], 'deploy');
	const at = (marker: string): number => steps.indexOf(marker);

	// The version is set before the build, which writes it into the API (`pnpm run gen`). A failing
	// build must leave the database untouched, so both builds run before the migration.
	it('installs, sets the version, builds, writes the build output, migrates, deploys and tests', () => {
		const order = [
			VERCEL_CLI_INSTALL,
			'echo "APP_VERSION=',
			'run: pnpm run build',
			'run: pnpm --filter @wegweiser/api run build:vercel',
			'run: pnpm --filter @wegweiser/api run db:migrate',
			`${VERCEL_CLI} deploy --prebuilt --prod`,
			'test:e2e --grep @smoke',
		].map((marker) => at(marker));

		expect(order).not.toContain(-1);
		expect(order).toStrictEqual(order.toSorted((first, second) => first - second));
	});

	it('builds the workspace and the build output once each', () => {
		expect(steps.match(/^\s+run: pnpm run build$/gmu)).toHaveLength(1);
		expect(steps.split('run build:vercel')).toHaveLength(2);
	});

	it('runs the Vercel CLI only to deploy, with the token in that step alone', () => {
		expect(vercelCommands(steps)).toBe(1);
		expect(steps.split('secrets.VERCEL_TOKEN')).toHaveLength(2);
		expect(steps).toMatch(
			/VERCEL_TOKEN: \$\{\{ secrets\.VERCEL_TOKEN \}\}\n\s+run: deploy-tools\/node_modules\/\.bin\/vercel deploy --prebuilt --prod /u,
		);
	});
});

describe('deploy-tools', () => {
	it('is installed by the deploy workflows only', () => {
		const installing = Object.entries(workflows)
			.filter(([, text]: readonly [string, string]) => text.includes('deploy-tools'))
			.map(([name]: readonly [string, string]) => name);

		expect(installing).toStrictEqual(['deploy.yml', 'storybook.yml']);
	});

	it('migrates the database only after the Vercel CLI is installed', () => {
		const text = workflows['deploy.yml'];

		expect(text.indexOf(VERCEL_CLI_INSTALL)).toBeLessThan(text.indexOf('run db:migrate'));
	});
});

describe(checkoutSteps, () => {
	const fixture = [
		'    steps:',
		'      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa # v1',
		'        with:',
		'          persist-credentials: false',
		'      - uses: actions/checkout@bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb # v1',
		'        with:',
		'          ref: main',
		'',
		'      - uses: actions/checkout@cccccccccccccccccccccccccccccccccccccccc # v1',
		'        with:',
		'          persist-credentials: false',
	].join('\n');

	it('ends each step at the next step, so a later checkout cannot hide a missing setting', () => {
		const steps = checkoutSteps(fixture);

		expect(steps).toHaveLength(3);
		expect(steps.map((step) => step.includes('persist-credentials: false'))).toStrictEqual([
			true,
			false,
			true,
		]);
	});
});

describe.each(Object.entries(workflows))('%s', (_name, text) => {
	// The token would stay in the checkout's Git config for every later step. release.yml pushes tags,
	// so its one checkout keeps the credentials (the exception pinned in its own describe block).
	it.skipIf(_name === 'release.yml')('sets persist-credentials: false on every checkout', () => {
		const steps = checkoutSteps(text);

		expect(steps).not.toStrictEqual([]);
		expect(steps.filter((step) => !/^\s+persist-credentials: false$/mu.test(step))).toStrictEqual(
			[],
		);
	});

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

	it('never runs a Vercel CLI from the root workspace, which has none', () => {
		expect(text).not.toMatch(/pnpm (?:exec |dlx )?vercel|npx vercel/u);
	});

	// Deploys upload what the repository built: our own build output, or a static folder.
	it('never lets Vercel pull project settings or build', () => {
		expect(text).not.toContain(`${VERCEL_CLI} build`);
		expect(text).not.toContain(`${VERCEL_CLI} pull`);
	});

	it('declares read-only contents permission at the top level', () => {
		expect(text).toMatch(/^permissions:\n\s+contents: read$/mu);
	});
});
