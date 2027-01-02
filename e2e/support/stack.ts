import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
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
const MAIL_PREFIX = 'Mail: ';
const REFUSED = 'An admin already exists';

/** What a command printed and how it ended. */
interface CommandResult {
	readonly exitCode: number | null;
	readonly stderr: string;
	readonly stdout: string;
}

/**
 * Runs Node in the app container of the local stack.
 *
 * @param args - The arguments of Node.
 * @param input - Its standard input.
 * @returns How it ended and what it printed.
 */
async function runNodeInApp(args: readonly string[], input = ''): Promise<CommandResult> {
	const command = spawn('docker', ['compose', 'exec', '-T', 'app', 'node', ...args], {
		cwd: REPOSITORY_ROOT,
		stdio: ['pipe', 'pipe', 'pipe'],
	});
	command.stdin.end(input);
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
	// The operator's first-admin command (plan 1b, Task 6).
	const { exitCode, stderr, stdout } = await runNodeInApp([
		'dist/cli/invite-first-admin.js',
		'--name',
		FIRST_ADMIN.name,
		'--email',
		FIRST_ADMIN.email,
	]);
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

/** A mail as it would go to the mail service. */
interface SentMail {
	readonly subject: string;
	readonly text: string;
	/** The address of the recipient. */
	readonly to: string;
}

/**
 * @param sent - What would go to the mail service.
 * @returns The mail.
 */
function sentMailOf(sent: unknown): SentMail {
	assert.ok(typeof sent === 'object' && sent !== null && 'subject' in sent && 'text' in sent);
	assert.ok('to' in sent && Array.isArray(sent.to));
	const recipient: unknown = sent.to[0];
	assert.ok(typeof recipient === 'object' && recipient !== null && 'email' in recipient);
	return {
		subject: String(sent.subject),
		text: String(sent.text),
		to: String(recipient.email),
	};
}

/**
 * Runs the job of the morning with mail on, which the stack has off (`#support/morning-job`). It
 * takes every reminder that is due, also those of the entries of other tests, and each goes out
 * only once: only one test may call it.
 *
 * @returns The mails it would have sent.
 * @throws {Error} When the job fails.
 */
async function runMorningJob(): Promise<SentMail[]> {
	const script = await readFile(path.join(import.meta.dirname, 'morning-job.ts'), 'utf8');
	const args = ['--input-type=module-typescript', '-'];
	const { exitCode, stderr, stdout } = await runNodeInApp(args, script);
	if (exitCode !== 0) throw new Error(`The job of the morning failed (${exitCode}): ${stderr}`);
	return stdout
		.split('\n')
		.filter((line) => line.startsWith(MAIL_PREFIX))
		.map((line) => sentMailOf(JSON.parse(line.slice(MAIL_PREFIX.length))));
}

export { ADMIN_STATE, CRON_SECRET, FIRST_ADMIN, SIGNED_OUT, inviteFirstAdmin, runMorningJob };
