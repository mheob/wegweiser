import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { text } from 'node:stream/consumers';

/** The repository root, where `docker compose` finds `compose.yaml`. */
const REPOSITORY_ROOT = path.join(import.meta.dirname, '..', '..');

/** The first admin's signed-in state, written by `auth.setup.ts`. Git-ignored with `e2e/.auth/`. */
const ADMIN_STATE = path.join(import.meta.dirname, '..', '.auth', 'admin.json');

/** A state without cookies: for signed-out visitors and for people who are invited in a test. */
const SIGNED_OUT = { cookies: [], origins: [] };

/** The first admin of the local stack, an invented person. */
const FIRST_ADMIN = { email: 'erika@example.org', name: 'Erika Beispiel' } as const;

/** The secret of the job endpoint: a local value of `compose.yaml`, for the throwaway stack only. */
const CRON_SECRET = process.env.E2E_CRON_SECRET ?? 'local-cron-secret-for-the-compose-stack-only';

const LINK_PREFIX = 'Invitation link: ';
const REFUSED = 'An admin already exists';

/** What a command printed and how it ended. */
interface CommandResult {
	readonly exitCode: number | null;
	readonly stderr: string;
	readonly stdout: string;
}

/**
 * Runs the operator's first-admin command (plan 1b, Task 6) in the app container of the local stack.
 *
 * @returns How it ended and what it printed.
 */
async function runFirstAdminCommand(): Promise<CommandResult> {
	const args = ['--name', FIRST_ADMIN.name, '--email', FIRST_ADMIN.email];
	const command = spawn(
		'docker',
		['compose', 'exec', '-T', 'app', 'node', 'dist/cli/invite-first-admin.js', ...args],
		{ cwd: REPOSITORY_ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
	);
	const [stdout, stderr] = await Promise.all([
		text(command.stdout),
		text(command.stderr),
		once(command, 'close'),
	]);
	return { exitCode: command.exitCode, stderr, stdout };
}

/**
 * Invites the first admin of the local Docker stack with the operator's command. Only for the
 * throwaway Compose stack, never against a deployed app. The link signs a person in: it is returned,
 * never printed, and no error message here contains it.
 *
 * @returns The invitation link.
 * @throws {Error} When an admin exists already (the stack's database is left from an earlier run), or
 *   when the command fails.
 */
async function inviteFirstAdmin(): Promise<string> {
	if (process.env.BASE_URL !== undefined) {
		throw new Error('The first-admin command runs only against the local stack');
	}
	const { exitCode, stderr, stdout } = await runFirstAdminCommand();
	const lines = stdout.split('\n');
	const linkLine = lines.find((line) => line.startsWith(LINK_PREFIX));
	if (exitCode === 0 && linkLine !== undefined) return linkLine.slice(LINK_PREFIX.length).trim();
	if (stdout.includes(REFUSED)) {
		throw new Error(`${REFUSED}. Reset the local stack: docker compose down -v`);
	}
	// Without a line that could hold a link, in case the command failed after printing it.
	const printed = lines.filter((line) => !line.startsWith(LINK_PREFIX)).join('\n');
	throw new Error(`The first-admin command failed (${exitCode}): ${printed} ${stderr}`.trim());
}

export { ADMIN_STATE, CRON_SECRET, FIRST_ADMIN, SIGNED_OUT, inviteFirstAdmin };
